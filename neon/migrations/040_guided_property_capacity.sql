-- Create pending-user property with zero units, then apply kind and capacity atomically through update_manager_building.
CREATE OR REPLACE FUNCTION public.complete_guided_building_setup(p_request_id uuid, p_details jsonb, p_history jsonb, p_building_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE actor public.profiles; b public.buildings; previous private.guided_building_setups; input jsonb;
 row_item jsonb; a public.apartments; charge_id uuid; collection_result jsonb; collection_id uuid; ids uuid[];
 fee numeric; cash numeric; reserve numeric; expenses numeric; monthly_paid numeric:=0; exceptional_paid numeric:=0;
 paid numeric; remaining numeric; amount numeric; per_unit numeric; start_m date; end_m date; m date;
 months integer; mode text; seen text[]:=ARRAY[]::text[]; unit_count integer; allocation_count integer:=0; reconcile_unit_id uuid;
BEGIN
 IF app_auth.user_id() IS NULL THEN RAISE EXCEPTION 'سجل الدخول أولًا' USING errcode='42501'; END IF;
 SELECT * INTO actor FROM public.profiles WHERE id=app_auth.user_id() FOR UPDATE;
 IF actor.id IS NULL OR actor.disabled_at IS NOT NULL THEN RAISE EXCEPTION 'غير مصرح' USING errcode='42501'; END IF;
 IF p_request_id IS NULL OR jsonb_typeof(p_details) IS DISTINCT FROM 'object' OR jsonb_typeof(p_history) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'راجع بيانات التسجيل'; END IF;
 input:=jsonb_build_object('details',p_details,'history',p_history,'building',p_building_id);
 SELECT * INTO previous FROM private.guided_building_setups WHERE request_id=p_request_id;
 IF FOUND THEN
  IF previous.actor_id<>actor.id OR NOT public.can_manage_bunyan_building(previous.building_id) OR previous.input<>input THEN RAISE EXCEPTION 'طلب مختلف بنفس رقم الحفظ'; END IF;
  RETURN (SELECT to_jsonb(saved) FROM public.buildings saved WHERE saved.id=previous.building_id);
 END IF;
 mode:=p_history->>'mode';fee:=(p_details->>'monthlyTarget')::numeric;
 unit_count:=(p_details->>'totalUnits')::integer;cash:=(p_history->>'cash')::numeric;reserve:=(p_history->>'reserve')::numeric;
 expenses:=coalesce((p_history->>'expenses')::numeric,0);per_unit:=coalesce((p_history->>'exceptionalPerUnit')::numeric,0);
 IF mode IS NULL OR mode NOT IN ('new','transfer') OR unit_count IS NULL OR unit_count NOT BETWEEN 1 AND 10000 OR fee IS NULL OR fee<=0 OR fee>9999999999.99 OR fee<>round(fee,2)
  OR cash IS NULL OR cash NOT BETWEEN 0 AND 9999999999.99 OR cash<>round(cash,2) OR reserve IS NULL OR reserve NOT BETWEEN 0 AND cash OR reserve<>round(reserve,2)
  OR expenses NOT BETWEEN 0 AND 9999999999.99 OR expenses<>round(expenses,2) OR per_unit NOT BETWEEN 0 AND 9999999999.99 OR per_unit<>round(per_unit,2)
  OR jsonb_typeof(p_history->'units') IS DISTINCT FROM 'array' OR jsonb_array_length(p_history->'units')<>unit_count THEN RAISE EXCEPTION 'راجع الأعداد والمبالغ وخانات الشقق'; END IF;
 IF p_history->>'startMonth' !~ '^\d{4}-(0[1-9]|1[0-2])$' OR p_history->>'endMonth' !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION 'راجع فترة الحسابات'; END IF;
 start_m:=((p_history->>'startMonth')||'-01')::date;end_m:=((p_history->>'endMonth')||'-01')::date;
 IF start_m IS NULL OR end_m IS NULL OR start_m<date '1900-01-01' OR start_m>end_m OR end_m>date_trunc('month',timezone('Africa/Cairo',now()))::date THEN RAISE EXCEPTION 'راجع فترة الحسابات السابقة'; END IF;
 months:=(extract(year from end_m)::integer-extract(year from start_m)::integer)*12+extract(month from end_m)::integer-extract(month from start_m)::integer+1;
 IF mode='new' AND (per_unit<>0 OR expenses<>0 OR start_m<>date_trunc('month',timezone('Africa/Cairo',now()))::date) THEN RAISE EXCEPTION 'العمارة الجديدة تبدأ من الشهر الحالي دون حسابات سابقة'; END IF;
 IF p_building_id IS NULL THEN
  IF actor.building_id IS NOT NULL THEN RAISE EXCEPTION 'حسابك مرتبط بعمارة بالفعل'; END IF;
  IF actor.role='building_admin' AND actor.approved THEN
   b:=jsonb_populate_record(NULL::public.buildings,public.create_manager_building(p_details));
  ELSE
   p_building_id:=public.create_building_for_current_user(p_details->>'name',coalesce(p_details->>'address',''),0,(p_details->>'totalFloors')::integer);
   SELECT * INTO b FROM public.buildings WHERE id=p_building_id;
  END IF;
 ELSE
  IF NOT public.can_manage_bunyan_building(p_building_id) THEN RAISE EXCEPTION 'غير مصرح بإدارة هذه العمارة' USING errcode='42501'; END IF;
  SELECT * INTO b FROM public.buildings WHERE id=p_building_id FOR UPDATE;
  IF b.id IS NULL OR b.balance<>0 OR coalesce(b.opening_balance,0)<>0 OR b.historical_adjustment_applied<>0 OR b.historical_monthly_collections_total<>0 OR b.historical_exceptional_collections_total<>0 OR b.historical_expenses_total<>0
   OR EXISTS(SELECT FROM public.payments WHERE building_id=b.id) OR EXISTS(SELECT FROM public.expenses WHERE building_id=b.id) OR EXISTS(SELECT FROM public.historical_monthly_allocations WHERE building_id=b.id)
   OR b.opening_cash_includes_history THEN RAISE EXCEPTION 'الحسابات مسجلة بالفعل. عدلها من بيانات العمارة؛ النقل متاح للعمارات بدون سجلات مالية فقط'; END IF;
 END IF;
 IF (SELECT count(*) FROM public.apartments WHERE building_id=b.id)>unit_count THEN RAISE EXCEPTION 'عدد الشقق لا يطابق بيانات العمارة'; END IF;
 PERFORM public.update_manager_building(b.id,p_details||'{"applyMonthlyFeeToAll":true,"reserveFund":0}');
 UPDATE public.buildings SET opening_cash_includes_history=true,collection_start_month=start_m WHERE id=b.id;
 IF per_unit>0 THEN
  IF length(btrim(coalesce(p_history->>'exceptionalTitle','')))<3 THEN RAISE EXCEPTION 'اكتب اسم التحصيل الاستثنائي'; END IF;
  SELECT array_agg(id ORDER BY id) INTO ids FROM public.apartments WHERE building_id=b.id;
  collection_result:=public.create_exceptional_collection(b.id,p_history->>'exceptionalTitle','حسابات سابقة عند بدء استخدام التطبيق','per_apartment',NULL,per_unit,ids,false);
  collection_id:=coalesce((collection_result->>'collection_id')::uuid,(collection_result->>'id')::uuid);
  IF collection_id IS NULL THEN RAISE EXCEPTION 'تعذر تأكيد بند التحصيل الاستثنائي'; END IF;
 END IF;
 FOR row_item IN SELECT value FROM jsonb_array_elements(p_history->'units') LOOP
  IF row_item->>'unitNumber'=ANY(seen) THEN RAISE EXCEPTION 'رقم شقة مكرر'; END IF;
  seen:=array_append(seen,row_item->>'unitNumber');
  SELECT * INTO a FROM public.apartments WHERE building_id=b.id AND unit_number=row_item->>'unitNumber' FOR UPDATE;
  IF a.id IS NULL THEN RAISE EXCEPTION 'رقم الشقة غير موجود'; END IF;
  UPDATE public.apartments SET resident_name=coalesce(nullif(btrim(row_item->>'residentName'),''),resident_name) WHERE id=a.id;
  paid:=coalesce((row_item->>'monthlyPaid')::numeric,0);amount:=coalesce((row_item->>'exceptionalPaid')::numeric,0);
  IF paid NOT BETWEEN 0 AND fee*months OR paid<>round(paid,2) OR amount NOT BETWEEN 0 AND per_unit OR amount<>round(amount,2) OR (mode='new' AND (paid<>0 OR amount<>0)) THEN RAISE EXCEPTION 'مدفوع الشقة أكبر من المطلوب أو غير صحيح'; END IF;
  allocation_count:=allocation_count+ceil(paid/fee)::integer;
  IF allocation_count>1500 THEN RAISE EXCEPTION 'الفترة والمدفوعات تتجاوز الحد المتاح للتوزيع (١٥٠٠ شهر للشقق)'; END IF;
  monthly_paid:=monthly_paid+paid;exceptional_paid:=exceptional_paid+amount;remaining:=paid;m:=start_m;
  WHILE remaining>0 LOOP
   INSERT INTO public.historical_monthly_allocations(building_id,apartment_id,month,amount) VALUES(b.id,a.id,m,least(fee,remaining));
   remaining:=remaining-least(fee,remaining);m:=(m+interval '1 month')::date;
  END LOOP;
  IF amount>0 THEN
   SELECT id INTO charge_id FROM public.payments WHERE building_id=b.id AND apartment_id=a.id AND exceptional_collection_id=collection_id AND is_assessment;
   INSERT INTO public.payments(building_id,apartment_id,unit_number,resident_name,amount,payment_date,month,method,notes,payment_type,exceptional_charge_id,is_opening_entry,recorded_by)
   VALUES(b.id,a.id,a.unit_number,a.resident_name,amount,end_m,to_char(end_m,'YYYY-MM'),'رصيد افتتاحي سابق','سداد استثنائي سابق عند نقل الحسابات','exceptional',charge_id,true,actor.id);
  END IF;
 END LOOP;
 IF (SELECT count(*) FROM public.historical_monthly_allocations WHERE building_id=b.id)>1500 THEN RAISE EXCEPTION 'الفترة المدخلة تتجاوز الحد المتاح للتوزيع (١٥٠٠ شهر للشقق)'; END IF;
 UPDATE public.buildings SET historical_monthly_collections_total=monthly_paid,historical_exceptional_collections_total=exceptional_paid,historical_expenses_total=expenses WHERE id=b.id;
 UPDATE public.buildings SET balance=cash,opening_balance=cash,reserve_fund=reserve WHERE id=b.id;
 FOR reconcile_unit_id IN SELECT id FROM public.apartments WHERE building_id=b.id ORDER BY id LOOP
  PERFORM private.reconcile_apartment_ledger(b.id,reconcile_unit_id);
 END LOOP;
 INSERT INTO private.guided_building_setups(request_id,actor_id,building_id,input) VALUES(p_request_id,actor.id,b.id,input);
 RETURN (SELECT to_jsonb(saved) FROM public.buildings saved WHERE saved.id=b.id);
END $function$
;

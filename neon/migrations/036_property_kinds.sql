-- Opt-in property types, backward compatible with all existing building subscriptions.
-- Existing records and older clients remain 'building'; unit counts and billing are unchanged.
ALTER TABLE public.buildings ADD COLUMN IF NOT EXISTS property_kind text NOT NULL DEFAULT 'building';
-- @statement
DO $migration$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'building_property_kind_allowed' AND conrelid = 'public.buildings'::regclass) THEN
  ALTER TABLE public.buildings ADD CONSTRAINT building_property_kind_allowed CHECK (property_kind IN ('building','village','compound'));
 END IF;
END $migration$;
-- @statement
CREATE OR REPLACE FUNCTION public.create_manager_building(p_details jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor public.profiles; result public.buildings; title text;
 units integer; floors integer; target numeric; reserve numeric;
BEGIN
 IF app_auth.user_id() IS NULL THEN RAISE EXCEPTION 'سجّل الدخول أولًا' USING errcode='42501'; END IF;
 SELECT * INTO actor FROM public.profiles WHERE id=app_auth.user_id() FOR UPDATE;
 IF NOT FOUND OR actor.role IS DISTINCT FROM 'building_admin' OR actor.approved IS DISTINCT FROM true
  OR actor.disabled_at IS NOT NULL THEN
  RAISE EXCEPTION 'إضافة العمارة متاحة للمدير المعتمد فقط' USING errcode='42501'; END IF;
 IF actor.building_id IS NOT NULL THEN RAISE EXCEPTION 'حسابك مرتبط بعمارة بالفعل؛ حدّث بيانات التطبيق'; END IF;
 IF p_details IS NULL OR jsonb_typeof(p_details)<>'object' THEN RAISE EXCEPTION 'بيانات العمارة غير صحيحة'; END IF;
 title:=nullif(btrim(p_details->>'name'),'');
 IF title IS NULL THEN RAISE EXCEPTION 'اكتب اسم العمارة'; END IF;
 units:=coalesce((p_details->>'totalUnits')::integer,0);
 floors:=coalesce((p_details->>'totalFloors')::integer,1);
 target:=coalesce((p_details->>'monthlyTarget')::numeric,0);
 reserve:=coalesce((p_details->>'reserveFund')::numeric,0);
 IF coalesce(p_details->>'propertyKind','building') NOT IN ('building','village','compound') THEN RAISE EXCEPTION 'نوع العقار غير صحيح'; END IF;
 IF units<0 OR floors<1 OR floors>100 OR target<0 OR reserve<0
  OR target='NaN'::numeric OR reserve='NaN'::numeric THEN RAISE EXCEPTION 'راجع الأعداد والمبالغ المدخلة'; END IF;
 INSERT INTO public.buildings(name,address,total_units,total_floors,balance,opening_balance,monthly_target,reserve_fund,property_kind,
  manager_name,manager_phone,manager2_name,manager2_phone,manager3_name,manager3_phone)
 VALUES(title,btrim(coalesce(p_details->>'address','')),units,floors,0,0,target,reserve,coalesce(p_details->>'propertyKind','building'),
  btrim(coalesce(p_details->>'managerName','')),btrim(coalesce(p_details->>'managerPhone','')),
  btrim(coalesce(p_details->>'manager2Name','')),btrim(coalesce(p_details->>'manager2Phone','')),
  btrim(coalesce(p_details->>'manager3Name','')),btrim(coalesce(p_details->>'manager3Phone','')))
 RETURNING * INTO result;
 UPDATE public.profiles SET building_id=result.id,apartment_id=NULL,updated_at=now() WHERE id=actor.id;
 PERFORM private.initialize_building_apartments(result.id);
 RETURN to_jsonb(result);
END $$;
-- @statement
CREATE OR REPLACE FUNCTION public.update_manager_building(p_building_id uuid, p_details jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 actor public.profiles;
 b public.buildings;
 existing_count integer;
 target_count integer;
 next_number integer := 1;
 inserted_count integer := 0;
 candidate text;
BEGIN
 IF app_auth.user_id() IS NULL THEN RAISE EXCEPTION 'سجّل الدخول أولًا' USING errcode='42501'; END IF;
 SELECT * INTO actor FROM public.profiles WHERE id=app_auth.user_id();
 IF NOT FOUND OR actor.role IS DISTINCT FROM 'building_admin' OR actor.approved IS DISTINCT FROM true
    OR actor.disabled_at IS NOT NULL OR actor.building_id IS DISTINCT FROM p_building_id THEN
   RAISE EXCEPTION 'غير مصرح بتعديل هذه العمارة' USING errcode='42501';
 END IF;
 IF p_details IS NULL OR jsonb_typeof(p_details) <> 'object' THEN RAISE EXCEPTION 'بيانات العمارة غير صحيحة'; END IF;
 SELECT * INTO b FROM public.buildings WHERE id=p_building_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'العمارة غير موجودة'; END IF;
 IF coalesce(p_details->>'propertyKind',b.property_kind) NOT IN ('building','village','compound') THEN RAISE EXCEPTION 'نوع العقار غير صحيح'; END IF;
 target_count := (p_details->>'totalUnits')::integer;
 IF target_count IS NULL OR target_count < 0 OR target_count > 10000
    OR coalesce((p_details->>'totalFloors')::integer,0) NOT BETWEEN 1 AND 100
    OR nullif(btrim(p_details->>'name'),'') IS NULL
    OR coalesce((p_details->>'monthlyTarget')::numeric,0) < 0
    OR coalesce((p_details->>'reserveFund')::numeric,0) < 0 THEN
   RAISE EXCEPTION 'راجع بيانات العمارة وعدد الشقق والأدوار';
 END IF;
 SELECT count(*) INTO existing_count FROM public.apartments WHERE building_id=p_building_id;
 IF target_count < existing_count THEN
   RAISE EXCEPTION 'لا يمكن تقليل عدد الشقق عن العدد المسجل دون مراجعة بياناتها';
 END IF;
 UPDATE public.buildings SET
   name=btrim(p_details->>'name'),
   address=btrim(coalesce(p_details->>'address','')),
   total_units=target_count,
   total_floors=(p_details->>'totalFloors')::integer,
   property_kind=coalesce(p_details->>'propertyKind',b.property_kind),
   monthly_target=coalesce((p_details->>'monthlyTarget')::numeric,0),
   reserve_fund=coalesce((p_details->>'reserveFund')::numeric,0),
   manager_name=btrim(coalesce(p_details->>'managerName','')),
   manager_phone=btrim(coalesce(p_details->>'managerPhone','')),
   manager2_name=btrim(coalesce(p_details->>'manager2Name','')),
   manager2_phone=btrim(coalesce(p_details->>'manager2Phone','')),
   manager3_name=btrim(coalesce(p_details->>'manager3Name','')),
   manager3_phone=btrim(coalesce(p_details->>'manager3Phone',''))
 WHERE id=p_building_id;
 -- Updating existing positive fees requires an explicit manager choice.
 IF coalesce((p_details->>'applyMonthlyFeeToAll')::boolean,false) THEN
   UPDATE public.apartments SET monthly_fee=coalesce((p_details->>'monthlyTarget')::numeric,0) WHERE building_id=p_building_id;
 ELSIF coalesce((p_details->>'monthlyTarget')::numeric,0)>0 THEN
   UPDATE public.apartments
   SET monthly_fee=(p_details->>'monthlyTarget')::numeric
   WHERE building_id=p_building_id AND monthly_fee=0;
 END IF;
 -- Use the lowest unused positive number, preserving all existing unit numbers.
 WHILE inserted_count < target_count-existing_count LOOP
   candidate := next_number::text;
   IF NOT EXISTS (SELECT 1 FROM public.apartments WHERE building_id=p_building_id AND unit_number=candidate) THEN
     INSERT INTO public.apartments
       (building_id,unit_number,floor,resident_name,resident_phone,monthly_fee,paid_amount,credit_balance,overdue_months,payment_status)
     VALUES (p_building_id,candidate,0,'','',coalesce((p_details->>'monthlyTarget')::numeric,0),0,0,0,'pending');
     inserted_count := inserted_count+1;
   END IF;
   next_number := next_number+1;
 END LOOP;
 RETURN jsonb_build_object('totalUnits',target_count,'createdUnits',inserted_count);
END $$;

begin;
create or replace function public.set_building_resident_contacts(p_building_id uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare item jsonb; touched integer := 0; n integer;
begin
  if app_auth.user_id() is null then raise exception 'سجّل الدخول أولًا' using errcode='42501'; end if;
  if not public.can_manage_bunyan_building(p_building_id) then raise exception 'غير مصرح بتعديل سكان هذه العمارة' using errcode='42501'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'بيانات الشقق غير صحيحة' using errcode='22023'; end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    update public.apartments
       set resident_name = coalesce(nullif(btrim(item->>'name'),''), resident_name),
           resident_phone = coalesce(nullif(btrim(item->>'phone'),''), resident_phone)
     where building_id = p_building_id and unit_number = item->>'unitNumber';
    get diagnostics n = row_count; touched := touched + n;
  end loop;
  return touched;
end $$;
grant execute on function public.set_building_resident_contacts(uuid,jsonb) to authenticated;
commit;

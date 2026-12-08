-- Send one promotional engagement notification per user per Cairo day at 17:00.
-- Operational notifications use separate schedulers and are not changed.
CREATE OR REPLACE FUNCTION public.schedule_daily_engagement()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare local_time timestamp:=now() at time zone 'Africa/Cairo'; slot_number integer; p record; msg public.engagement_messages; total integer:=0;
begin
  -- Never catch up missed slots or send outside the single daily 17:00 window.
  if extract(hour from local_time) <> 17 or extract(minute from local_time)>9 then return 0; end if;
  slot_number:=17;
  perform pg_advisory_xact_lock(818403);
  for p in select x.* from public.profiles x where x.approved and x.disabled_at is null and x.building_id is not null and x.role in ('building_admin','owner','tenant') and exists(select 1 from public.push_devices d where d.user_id=x.id)
  loop
    if exists(select 1 from public.engagement_history h where h.user_id=p.id and h.day=local_time::date and h.slot=slot_number) then continue; end if;
    select * into msg from public.engagement_messages m where not exists(select 1 from public.engagement_history h where h.user_id=p.id and h.message_id=m.id) order by md5(p.id::text||m.id) limit 1;
    if msg.id is null then continue; end if;
    insert into public.engagement_history values(p.id,msg.id,local_time::date,slot_number);
    insert into public.app_notifications(recipient_id,building_id,category,title,body,manager_target,member_target,source_key) values(p.id,p.building_id,'engagement',msg.title,msg.body,'dashboard','home','engagement:'||msg.id);
    total:=total+1;
  end loop;
  return total;
end; $function$
;

begin;

create table if not exists public.reserve_fund_entries (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id) on delete cascade,
  kind text not null check (kind in ('in','out')),
  amount numeric not null check (amount > 0),
  purpose text,
  recipient text,
  approved_by text,
  note text,
  entry_date date not null default current_date,
  created_by uuid default app_auth.user_id(),
  created_at timestamptz not null default now(),
  constraint reserve_fund_out_needs_details check (
    kind = 'in' or (coalesce(btrim(purpose),'') <> '' and coalesce(btrim(recipient),'') <> '' and coalesce(btrim(approved_by),'') <> '')
  )
);

create index if not exists reserve_fund_entries_building_idx on public.reserve_fund_entries (building_id, entry_date desc, created_at desc);

alter table public.reserve_fund_entries enable row level security;

drop policy if exists reserve_fund_admin_all on public.reserve_fund_entries;
create policy reserve_fund_admin_all on public.reserve_fund_entries
  for all using (public.can_manage_bunyan_building(building_id))
  with check (public.can_manage_bunyan_building(building_id));

create or replace function public.reserve_fund_balance(p_building_id uuid)
returns numeric language sql stable security definer set search_path to 'public' as $$
  select coalesce((select sum(case when kind='in' then amount else -amount end)
                   from public.reserve_fund_entries where building_id = p_building_id), 0);
$$;

create or replace function public.reserve_fund_summary(p_building_id uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare opening numeric; tin numeric; tout numeric; mine public.profiles;
begin
  if app_auth.user_id() is null then raise exception 'سجّل الدخول أولًا' using errcode='42501'; end if;
  select * into mine from public.profiles where id = app_auth.user_id();
  if mine.id is null or mine.building_id is distinct from p_building_id then
    raise exception 'غير مصرح بعرض صندوق هذه العمارة' using errcode='42501';
  end if;
  select coalesce(reserve_fund,0) into opening from public.buildings where id = p_building_id;
  select coalesce(sum(amount) filter (where kind='in'),0), coalesce(sum(amount) filter (where kind='out'),0)
    into tin, tout from public.reserve_fund_entries where building_id = p_building_id;
  return jsonb_build_object('opening', coalesce(opening,0), 'in_total', tin, 'out_total', tout, 'balance', coalesce(opening,0) + tin - tout);
end $$;

create or replace function public.add_reserve_fund_entry(
  p_building_id uuid, p_kind text, p_amount numeric, p_purpose text default null,
  p_recipient text default null, p_approved_by text default null, p_note text default null,
  p_entry_date date default current_date)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare new_id uuid; opening numeric; bal numeric;
begin
  if app_auth.user_id() is null then raise exception 'سجّل الدخول أولًا' using errcode='42501'; end if;
  if not public.can_manage_bunyan_building(p_building_id) then
    raise exception 'غير مصرح بإدارة صندوق هذه العمارة' using errcode='42501';
  end if;
  if p_kind not in ('in','out') then raise exception 'نوع الحركة غير صحيح' using errcode='22023'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'اكتب مبلغًا أكبر من صفر' using errcode='22023'; end if;
  if p_kind = 'out' then
    if coalesce(btrim(p_purpose),'') = '' then raise exception 'اكتب غرض الصرف' using errcode='22023'; end if;
    if coalesce(btrim(p_recipient),'') = '' then raise exception 'اكتب المستلم' using errcode='22023'; end if;
    if coalesce(btrim(p_approved_by),'') = '' then raise exception 'اكتب المعتمد للصرف' using errcode='22023'; end if;
    select coalesce(reserve_fund,0) into opening from public.buildings where id = p_building_id for update;
    bal := coalesce(opening,0) + public.reserve_fund_balance(p_building_id);
    if p_amount > bal then raise exception 'الصرف أكبر من رصيد الصندوق (%)', bal using errcode='22023'; end if;
  end if;
  insert into public.reserve_fund_entries (building_id, kind, amount, purpose, recipient, approved_by, note, entry_date, created_by)
  values (p_building_id, p_kind, p_amount, nullif(btrim(p_purpose),''), nullif(btrim(p_recipient),''), nullif(btrim(p_approved_by),''), nullif(btrim(p_note),''), coalesce(p_entry_date, current_date), app_auth.user_id())
  returning id into new_id;
  return jsonb_build_object('id', new_id, 'summary', public.reserve_fund_summary(p_building_id));
end $$;

grant execute on function public.reserve_fund_summary(uuid) to authenticated;
grant execute on function public.add_reserve_fund_entry(uuid,text,numeric,text,text,text,text,date) to authenticated;
grant execute on function public.reserve_fund_balance(uuid) to authenticated;
grant select, insert, update, delete on public.reserve_fund_entries to authenticated;

commit;

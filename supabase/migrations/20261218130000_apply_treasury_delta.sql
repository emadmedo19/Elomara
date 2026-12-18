-- Treasury balance changes must be applied by the database, not by the browser.
-- The web client used to read buildings.balance into memory, add the delta and
-- write the absolute result back. Two managers recording a payment at the same
-- moment overwrote each other and the treasury drifted below the ledger.
--
-- apply_treasury_delta adds the delta to the stored balance inside one
-- statement, so concurrent callers queue on the row lock and no update is lost.
-- The Neon backend already does this in mutate_financial_entry.

create or replace function public.apply_treasury_delta(
  p_building_id uuid,
  p_delta numeric
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance numeric;
begin
  if p_building_id is null then
    raise exception 'building id is required' using errcode = '22023';
  end if;

  -- A security definer function bypasses RLS, so the caller's membership is
  -- checked here: an approved building admin of exactly this building.
  if not exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'building_admin'
      and p.approved
      and p.disabled_at is null
      and p.building_id = p_building_id
  ) then
    raise exception 'not authorized for this building' using errcode = '42501';
  end if;

  if p_delta is null or p_delta = 0 then
    select b.balance into v_balance from public.buildings b where b.id = p_building_id;
    if v_balance is null then
      raise exception 'building not found' using errcode = 'P0002';
    end if;
    return v_balance;
  end if;

  update public.buildings b
  set balance = coalesce(b.balance, 0) + p_delta,
      updated_at = now()
  where b.id = p_building_id
  returning b.balance into v_balance;

  if v_balance is null then
    raise exception 'building not found' using errcode = 'P0002';
  end if;

  return v_balance;
end;
$$;

revoke all on function public.apply_treasury_delta(uuid, numeric) from public;
grant execute on function public.apply_treasury_delta(uuid, numeric) to authenticated;

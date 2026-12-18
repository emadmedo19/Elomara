-- Platform deletion controls.
--
-- The platform administrator is whoever is recorded in private.platform_owners
-- (keyed by Neon user id) and linked through private.auth_identity_map, which is
-- the same path platform_subscription_admin already uses. There is no
-- profiles.role value for it: the live profiles_role_check allows only
-- building_admin/owner/tenant/pending, and the old global admin helpers are
-- revoked. This file therefore adds no role and widens no constraint.
--
-- A building can already be deleted by its own manager through
-- clear_building_data(). What the platform subscriptions screen needs is the
-- same operation authorised by a platform administrator, plus the ability to
-- remove an account so the person can register again.
--
-- Both functions refuse the cases whose policy is not settled instead of
-- guessing a cascade: an active Google Play subscription, an account that still
-- manages a building with other members, and another platform administrator.


-- One authoritative check, used by every function below. It fails closed: if the
-- owner table is absent (a database rebuilt from the migrations alone), nobody is
-- an owner and every call is refused.
CREATE OR REPLACE FUNCTION private.is_platform_owner()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  -- plpgsql, not sql: the body is resolved at run time, so this function can be
  -- created on a database where the owner table is absent and still fail closed.
  IF to_regclass('private.platform_owners') IS NULL THEN RETURN false; END IF;
  RETURN app_auth.user_id() IS NOT NULL AND EXISTS (
    SELECT 1 FROM private.platform_owners o
    JOIN private.auth_identity_map m ON m.neon_user_id = o.neon_user_id
    WHERE m.app_user_id = app_auth.user_id()
  );
END; $$;
REVOKE ALL ON FUNCTION private.is_platform_owner() FROM PUBLIC, anon, authenticated;

-- Shared body: remove one application identity completely, so the same email can
-- register again. Financial rows keep their history because their user columns
-- are ON DELETE SET NULL (payments.recorded_by, expenses.approved_by, ...).
CREATE OR REPLACE FUNCTION private.delete_app_identity(target_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  native_id text;
  authored_invites int;
  authored_codes int;
BEGIN
  -- Links the target authored reference the identity without ON DELETE. Removing
  -- them would change buildings that survive, which is not approved, and unlinking
  -- is not verified on the live schema, so this shared path refuses and names the
  -- dependency. Links inside a building being deleted are already gone here.
  SELECT count(*) INTO authored_invites FROM public.building_invites i
   WHERE i.invited_by = target_user_id;
  IF authored_invites > 0 THEN
    RAISE EXCEPTION 'الحساب ده كتب % دعوة انضمام لسه موجودة. لازم تتشال أو تتنقل الأول قبل حذف الحساب.', authored_invites
      USING ERRCODE='23503';
  END IF;
  SELECT count(*) INTO authored_codes FROM public.building_access_codes c
   WHERE c.created_by = target_user_id;
  IF authored_codes > 0 THEN
    RAISE EXCEPTION 'الحساب ده أنشأ % كود دخول لسه موجود. لازم يتشال أو يتنقل الأول قبل حذف الحساب.', authored_codes
      USING ERRCODE='23503';
  END IF;

  SELECT m.neon_user_id INTO native_id
    FROM private.auth_identity_map m WHERE m.app_user_id = target_user_id;
  DELETE FROM public.push_devices WHERE user_id = target_user_id;
  IF native_id IS NOT NULL THEN
    -- Cascades to the OAuth credentials, sessions and the identity mapping.
    DELETE FROM neon_auth."user" WHERE id::text = native_id;
  END IF;
  DELETE FROM app_auth.users WHERE id = target_user_id;
END; $$;
REVOKE ALL ON FUNCTION private.delete_app_identity(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.platform_delete_building(
  target_building_id uuid,
  confirmation text,
  delete_manager_account boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  b public.buildings;
  manager_id uuid;
  manager_has_other_building boolean := false;
  paid_subscription int;
  dependency_count int;
  account_deleted boolean := false;
BEGIN
  IF app_auth.user_id() IS NULL THEN RAISE EXCEPTION 'سجّل الدخول أولًا' USING ERRCODE='42501'; END IF;
  IF NOT private.is_platform_owner() THEN
    RAISE EXCEPTION 'غير مصرح بحذف العمارات' USING ERRCODE='42501';
  END IF;

  SELECT * INTO b FROM public.buildings WHERE id = target_building_id FOR UPDATE;
  IF b.id IS NULL THEN RAISE EXCEPTION 'العمارة غير موجودة' USING ERRCODE='P0002'; END IF;
  IF confirmation IS DISTINCT FROM 'حذف عمارة ' || b.name THEN
    RAISE EXCEPTION 'اكتب عبارة التأكيد كما هي';
  END IF;

  -- A Play subscription belongs to the purchaser's Google account and its rows
  -- cascade with the building, so deleting the building would erase the billing
  -- evidence while Google may still be charging. Refuse and ask for a cancel.
  -- The read-only subscription guard (022) raises on any write to an expired
  -- building, so the purge cannot proceed there. Name the state and the two
  -- resolutions instead of surfacing the guard's own error half way through.
  IF to_regprocedure('public.building_subscription_allows_writes(uuid)') IS NOT NULL
     AND NOT public.building_subscription_allows_writes(b.id) THEN
    -- Accurate and neutral: no exception is offered, because none exists, and no
    -- renewal is promised or performed here.
    RAISE EXCEPTION 'اشتراك العمارة دي منتهي، والنظام بيمنع أي تعديل على بياناتها. الحذف مش متاح في الحالة دي.'
      USING ERRCODE='P0001';
  END IF;

  -- Any purchase row at all, not only a live one: private.play_purchases cascades
  -- with the building, so deleting it would erase the payment provider history.
  SELECT count(*) INTO paid_subscription FROM private.play_purchases pp
   WHERE pp.building_id = b.id;
  IF paid_subscription > 0 THEN
    RAISE EXCEPTION 'العمارة عليها سجل شراء من Google Play. الحذف هيمسح سجل المدفوعات، فمحتاج مراجعة قبل كده.';
  END IF;

  SELECT p.id INTO manager_id FROM public.profiles p
   WHERE p.building_id = b.id AND p.role = 'building_admin'
   ORDER BY p.updated_at LIMIT 1;

  -- When the manager's account goes too, links they authored in OTHER buildings must
  -- be resolved first. Checked before a single row is touched.
  IF delete_manager_account AND manager_id IS NOT NULL THEN
    SELECT count(*) INTO dependency_count FROM public.building_invites i
     WHERE i.invited_by = manager_id AND i.building_id <> b.id;
    IF dependency_count > 0 THEN
      RAISE EXCEPTION 'حساب مدير العقار كتب % دعوة انضمام في عقار تاني. لازم تتشال أو تتنقل الأول.', dependency_count
        USING ERRCODE='23503';
    END IF;
    SELECT count(*) INTO dependency_count FROM public.building_access_codes c
     WHERE c.created_by = manager_id AND c.building_id <> b.id;
    IF dependency_count > 0 THEN
      RAISE EXCEPTION 'حساب مدير العقار أنشأ % كود دخول في عقار تاني. لازم يتشال أو يتنقل الأول.', dependency_count
        USING ERRCODE='23503';
    END IF;
  END IF;

  -- Same order as clear_building_data(): children first, so a failure anywhere
  -- rolls the whole deletion back.
  DELETE FROM public.historical_monthly_allocations WHERE building_id = b.id;
  DELETE FROM public.payments WHERE building_id = b.id;
  DELETE FROM public.expenses WHERE building_id = b.id;
  DELETE FROM public.payment_audit_logs WHERE building_id = b.id;
  DELETE FROM public.financial_audit_log WHERE building_id = b.id;
  DELETE FROM private.financial_mutation_requests WHERE building_id = b.id;
  DELETE FROM public.maintenance_tickets WHERE building_id = b.id;
  DELETE FROM public.facility_bookings WHERE building_id = b.id;
  DELETE FROM public.announcements WHERE building_id = b.id;
  DELETE FROM public.building_polls WHERE building_id = b.id;
  DELETE FROM public.exceptional_collections WHERE building_id = b.id;
  DELETE FROM public.building_treasury_settings_audit WHERE building_id = b.id;
  -- Subscription history is retained independently of the deleted building, and a
  -- consumed VIP code is revoked rather than returned to the pool. The order
  -- matters: vip_codes_check requires a building whenever redeemed_at is set.
  -- Only the identifiers and billing timestamps needed for integrity and audit.
  -- No building name, no resident data: this is not a recoverable archive.
  INSERT INTO private.subscription_events(building_id,event_type,metadata)
  SELECT NULL,'building_deleted',jsonb_build_object(
    'deleted_building_id',b.id,'deleted_by',app_auth.user_id(),
    'vip_redemptions',coalesce(jsonb_agg(jsonb_build_object('code_id',v.id,'redeemed_at',v.redeemed_at,'revoked_at',v.revoked_at)) FILTER(WHERE v.id IS NOT NULL),'[]'::jsonb))
  FROM private.vip_codes v WHERE v.redeemed_building_id = b.id;
  UPDATE private.vip_codes SET revoked_at = coalesce(revoked_at, now()), redeemed_at = NULL, redeemed_building_id = NULL
    WHERE redeemed_building_id = b.id;
  UPDATE private.subscription_events SET metadata = metadata || jsonb_build_object('deleted_building_id', b.id), building_id = NULL
    WHERE building_id = b.id;

  DELETE FROM public.building_join_requests WHERE building_id = b.id;
  DELETE FROM public.building_invites WHERE building_id = b.id;
  DELETE FROM public.building_access_codes WHERE building_id = b.id;
  DELETE FROM public.app_settings WHERE building_id = b.id;
  -- The building's own subscription row goes with it. Payment provider history is a
  -- different table (private.play_purchases) and already blocks the delete above.
  IF to_regclass('public.building_subscriptions') IS NOT NULL THEN
    DELETE FROM public.building_subscriptions WHERE building_id = b.id;
  END IF;
  UPDATE public.profiles SET building_id = NULL, apartment_id = NULL,
    approved = (role = 'building_admin'),
    role = CASE WHEN role = 'building_admin' THEN role ELSE 'pending' END,
    updated_at = now()
    WHERE building_id = b.id;
  DELETE FROM public.apartments WHERE building_id = b.id;
  DELETE FROM public.buildings WHERE id = b.id;
  DELETE FROM public.app_notifications WHERE building_id = b.id;

  IF delete_manager_account AND manager_id IS NOT NULL THEN
    -- An administrator who still runs another building keeps the account.
    SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = manager_id AND p.building_id IS NOT NULL)
      INTO manager_has_other_building;
    IF NOT manager_has_other_building THEN
      PERFORM private.delete_app_identity(manager_id);
      account_deleted := true;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'deleted', true,
    'building_name', b.name,
    'account_deleted', account_deleted,
    'account_kept', delete_manager_account AND NOT account_deleted
  );
END; $$;
REVOKE ALL ON FUNCTION public.platform_delete_building(uuid,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_delete_building(uuid,text,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.platform_delete_account(
  target_user_id uuid,
  confirmation text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  target public.profiles;
  other_members int;
  dependency_count int;
  paid_subscription int;
BEGIN
  IF app_auth.user_id() IS NULL THEN RAISE EXCEPTION 'سجّل الدخول أولًا' USING ERRCODE='42501'; END IF;
  IF NOT private.is_platform_owner() THEN
    RAISE EXCEPTION 'غير مصرح بحذف الحسابات' USING ERRCODE='42501';
  END IF;
  IF target_user_id = app_auth.user_id() THEN
    RAISE EXCEPTION 'لا يمكن حذف حسابك من هنا. استخدم حذف حسابي.' USING ERRCODE='42501';
  END IF;
  IF confirmation IS DISTINCT FROM 'حذف حساب نهائي' THEN
    RAISE EXCEPTION 'اكتب عبارة التأكيد كما هي';
  END IF;

  SELECT * INTO target FROM public.profiles WHERE id = target_user_id FOR UPDATE;
  IF target.id IS NULL THEN RAISE EXCEPTION 'الحساب غير موجود' USING ERRCODE='P0002'; END IF;
  IF EXISTS (
    SELECT 1 FROM private.platform_owners o
    JOIN private.auth_identity_map m ON m.neon_user_id = o.neon_user_id
    WHERE m.app_user_id = target.id
  ) THEN
    RAISE EXCEPTION 'لا يمكن حذف حساب مدير المنصة من هنا.' USING ERRCODE='42501';
  END IF;

  -- Removing the manager would leave the building without one. That needs a
  -- successor decision, which this screen must not guess.
  -- A building that survives must keep a manager, so an account-only delete is
  -- refused for any manager who still has a building, even an empty one. Removing
  -- a manager means transferring management first, or deleting the building with
  -- delete_manager_account.
  IF target.role = 'building_admin' AND target.building_id IS NOT NULL THEN
    RAISE EXCEPTION 'الحساب مدير عمارة. انقل إدارة العمارة لساكن معتمد أولًا، أو احذف العمارة مع حسابها.'
      USING ERRCODE='42501';
  END IF;

  -- Same rule as the building: any purchase row, live or historical, is payment
  -- provider history that a cascading delete would destroy.
  SELECT count(*) INTO paid_subscription FROM private.play_purchases pp
   WHERE pp.admin_id = target.id;
  IF paid_subscription > 0 THEN
    RAISE EXCEPTION 'على الحساب سجل شراء من Google Play. الحذف هيمسح سجل المدفوعات، فمحتاج مراجعة قبل كده.';
  END IF;

  -- Invitations and access codes the target authored reference the identity
  -- without ON DELETE. Deleting them would change buildings that survive, which is
  -- not approved, and unlinking is not verified on the live schema, so the delete
  -- is refused with the dependency named.
  PERFORM private.delete_app_identity(target.id);
  RETURN jsonb_build_object('deleted', true);
END; $$;
REVOKE ALL ON FUNCTION public.platform_delete_account(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_delete_account(uuid,text) TO authenticated;


-- The owner asked for one unvocalized confirmation phrase across every deletion
-- flow: «حذف حسابي نهائي» and «حذف حساب نهائي» (no tanween, nothing to type with
-- an accent). These two replace the earlier definitions with the same bodies.
CREATE OR REPLACE FUNCTION public.delete_my_account(confirmation text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid:=app_auth.user_id(); mine public.profiles;
begin
 -- Older installed clients still send the accented phrase, so both are accepted.
 if me is null or confirmation not in ('حذف حسابي نهائي','حذف حسابي نهائيًا') then raise exception 'Confirmation required'; end if;
 if not exists(select 1 from app_auth.users where id=me) then raise exception 'Account not found'; end if;
 select * into mine from public.profiles where id=me;
 if mine.role='building_admin' and mine.building_id is not null then
   perform 1 from public.buildings where id=mine.building_id for update;
   if not exists(select 1 from public.profiles where building_id=mine.building_id and id<>me and role='building_admin' and approved and disabled_at is null) then raise exception 'LAST_MANAGER'; end if;
 end if;
 -- Personal requests and device/inbox data cascade; shared accounting remains.
 delete from public.building_invites where invited_by=me;
 delete from public.building_access_codes where created_by=me;
 delete from app_auth.users where id=me;
end $function$
;

CREATE OR REPLACE FUNCTION public.delete_account_with_successor(confirmation text, successor_id uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  me uuid := app_auth.user_id();
  native_id text := auth.user_id();
  mine public.profiles;
  successor public.profiles;
BEGIN
  IF me IS NULL OR confirmation NOT IN ('حذف حسابي نهائي','حذف حسابي نهائيًا') THEN
    RAISE EXCEPTION 'اكتب عبارة التأكيد لحذف حسابك' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM neon_auth."user" n JOIN private.auth_identity_map m ON m.neon_user_id=n.id::text
    WHERE m.app_user_id=me AND m.neon_user_id=native_id AND n."emailVerified" AND NOT coalesce(n.banned,false)) THEN
    RAISE EXCEPTION 'سجّل الدخول مجددًا قبل حذف الحساب' USING ERRCODE='42501';
  END IF;
  SELECT * INTO mine FROM public.profiles WHERE id=me;
  IF mine.building_id IS NOT NULL THEN
    PERFORM 1 FROM public.buildings WHERE id=mine.building_id FOR UPDATE;
  END IF;
  SELECT * INTO mine FROM public.profiles WHERE id=me FOR UPDATE;
  IF mine.role='building_admin' AND mine.building_id IS NOT NULL THEN
    IF NOT mine.approved OR mine.disabled_at IS NOT NULL THEN
      RAISE EXCEPTION 'لا توجد صلاحية لنقل إدارة العمارة' USING ERRCODE='42501';
    END IF;
    SELECT p.* INTO successor FROM public.profiles p
      JOIN public.apartments a ON a.id=p.apartment_id AND a.building_id=p.building_id
      WHERE p.id=successor_id AND p.id<>me AND p.building_id=mine.building_id
        AND p.role IN ('owner','tenant') AND p.approved AND p.disabled_at IS NULL FOR UPDATE OF p;
    IF successor.id IS NULL THEN
      RAISE EXCEPTION 'اختار ساكنًا معتمدًا من نفس العمارة ليصبح المدير البديل';
    END IF;
    UPDATE public.profiles SET role='building_admin',updated_at=now() WHERE id=successor.id;
    UPDATE public.buildings SET manager_name=successor.full_name,manager_phone=coalesce(successor.phone,''),updated_at=now()
      WHERE id=mine.building_id;
  END IF;
  DELETE FROM public.building_invites WHERE invited_by=me;
  DELETE FROM public.building_access_codes WHERE created_by=me;
  -- Native user FKs cascade to OAuth credentials and all native sessions.
  DELETE FROM neon_auth."user" WHERE id::text=native_id;
  DELETE FROM app_auth.users WHERE id=me;
END; $$;
REVOKE ALL ON FUNCTION public.delete_account_with_successor(text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.delete_account_with_successor(text,uuid) TO authenticated;

-- delete_account_with_successor is the client entry point and stays callable by
-- the signed-in user. delete_my_account is the imported legacy function that
-- 004 revoked on purpose ("must not be used to bypass the successor requirement
-- or leave live Neon credentials"), so the redefinition above is followed by the
-- same revoke: it must not become reachable again by accident.
GRANT EXECUTE ON FUNCTION public.delete_account_with_successor(text,uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_my_account(text) FROM authenticated, anon, PUBLIC;

-- The platform panel lists accounts through this function. The legacy
-- list_all_bunyan_users helper is revoked and also reads app_auth.users.created_at,
-- a column that does not exist, so it is not used here.
CREATE OR REPLACE FUNCTION public.platform_list_accounts()
RETURNS TABLE(user_id uuid, email text, phone text, full_name text, role text,
              approved boolean, building_id uuid, apartment_id uuid,
              registered_at timestamptz, disabled_at timestamptz,
              is_self boolean, is_platform_owner boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NOT private.is_platform_owner() THEN
    RAISE EXCEPTION 'غير مصرح بعرض الحسابات' USING ERRCODE='42501';
  END IF;
  RETURN QUERY
  SELECT p.id, u.email::text, p.phone, coalesce(p.full_name,''), p.role,
         p.approved, p.building_id, p.apartment_id, p.created_at, p.disabled_at,
         p.id = app_auth.user_id(),
         EXISTS (SELECT 1 FROM private.platform_owners o
                  JOIN private.auth_identity_map m ON m.neon_user_id = o.neon_user_id
                  WHERE m.app_user_id = p.id)
  FROM public.profiles p
  JOIN app_auth.users u ON u.id = p.id
  ORDER BY p.created_at DESC;
END; $$;
REVOKE ALL ON FUNCTION public.platform_list_accounts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.platform_list_accounts() TO authenticated;

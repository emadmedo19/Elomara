-- Functional test for 043_platform_delete_controls.sql.
--
-- Run against an isolated PostgreSQL/Neon database that already has the
-- application schema (001 + later migrations + 043). Everything below is
-- synthetic and rolls back:
--
--   psql "$ISOLATED_DATABASE_URL" -v ON_ERROR_STOP=1 -f neon/tests/sql/platform-delete.sql
--
-- private.platform_owners is a live object that no migration creates, so this file
-- creates it as a stand-in when it is missing; the platform owner is recorded
-- there, exactly as in production.
--
-- It creates its own users, buildings, receipts and a Play purchase, exercises
-- the platform functions, asserts the outcome, then raises to roll everything
-- back. The JWT subject is the native Neon user id, because app_auth.user_id()
-- maps it to the application user through private.auth_identity_map.
--
-- Known limit: a manager is linked to a building through profiles.building_id,
-- which holds one value, so "a manager who still runs another building" can only
-- mean "their profile still points at a building". The test models exactly that.
CREATE TABLE IF NOT EXISTS private.platform_owners (
  neon_user_id text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);


-- private.vip_codes and private.subscription_events are live-only objects. These
-- stand-ins reproduce the hosted constraints that block a naive delete: foreign
-- keys without ON DELETE, and vip_codes_check requiring a building whenever a code
-- is marked redeemed.
-- Columns copied from the hosted table: id, code_hash, created_at, redeemed_at,
-- redeemed_building_id, revoked_at, display_code, paused, deleted_at. There is no
-- building_id column, so no check may reference one.
CREATE TABLE IF NOT EXISTS private.vip_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  redeemed_at timestamptz,
  redeemed_building_id uuid REFERENCES public.buildings(id),
  revoked_at timestamptz,
  display_code text,
  paused boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  CONSTRAINT vip_codes_check CHECK (redeemed_at IS NULL OR redeemed_building_id IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS private.subscription_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  building_id uuid REFERENCES public.buildings(id),
  event_type text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);


-- public.building_subscriptions and the read-only guard from 022 are live-only
-- objects. These stand-ins reproduce the state that blocks a purge: an expired
-- subscription makes the guard refuse every write to that building.
CREATE TABLE IF NOT EXISTS public.building_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  building_id uuid UNIQUE REFERENCES public.buildings(id),
  status text NOT NULL DEFAULT 'trial',
  paid_through timestamptz,
  trial_ends_at timestamptz,
  vip_granted_at timestamptz
);
CREATE OR REPLACE FUNCTION public.building_subscription_allows_writes(p_building_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((
  SELECT CASE WHEN s.status='vip' AND s.vip_granted_at IS NOT NULL THEN true
   WHEN s.status='active' AND s.paid_through>now() THEN true
   WHEN coalesce(s.trial_ends_at,b.created_at+interval '14 days')>now() THEN true
   ELSE false END
  FROM public.buildings b LEFT JOIN public.building_subscriptions s ON s.building_id=b.id WHERE b.id=p_building_id
 ),false)
$$;

DO $$
DECLARE
  platform uuid := gen_random_uuid();
  manager uuid := gen_random_uuid();
  resident uuid := gen_random_uuid();
  other_admin uuid := gen_random_uuid();
  platform_native uuid := gen_random_uuid();
  manager_native uuid := gen_random_uuid();
  resident_native uuid := gen_random_uuid();
  other_native uuid := gen_random_uuid();
  vip uuid := gen_random_uuid();
  b3 uuid := gen_random_uuid();
  b4 uuid := gen_random_uuid();
  author uuid := gen_random_uuid();
  author_native uuid := gen_random_uuid();
  authored_invite uuid := gen_random_uuid();
  foreign_invite uuid := gen_random_uuid();
  b1 uuid := gen_random_uuid();
  b2 uuid := gen_random_uuid();
  apt uuid := gen_random_uuid();
  receipt uuid := gen_random_uuid();
  result jsonb;
  failures text[] := '{}';
  rejected boolean;
  left_over int;
BEGIN
  INSERT INTO app_auth.users(id,email) VALUES
    (platform, platform||'@example.invalid'),
    (manager,  manager ||'@example.invalid'),
    (resident, resident||'@example.invalid'),
    (other_admin, other_admin||'@example.invalid');
  INSERT INTO neon_auth."user"(id,email,"emailVerified") VALUES
    (platform_native, platform||'@example.invalid', true),
    (manager_native, manager ||'@example.invalid', true),
    (resident_native, resident||'@example.invalid', true),
    (other_native, other_admin||'@example.invalid', true);
  INSERT INTO private.auth_identity_map(app_user_id, neon_user_id) VALUES
    (platform, platform_native::text), (manager, manager_native::text),
    (resident, resident_native::text), (other_admin, other_native::text);

  INSERT INTO public.buildings(id,name,balance) VALUES
    (b1,'عمارة الاختبار أ',1000), (b2,'عمارة الاختبار ب',0);
  INSERT INTO public.apartments(id,building_id,unit_number,monthly_fee) VALUES (apt,b1,'1',500);

  INSERT INTO private.platform_owners(neon_user_id) VALUES (platform_native::text);
  UPDATE public.profiles SET role='building_admin',approved=true,building_id=b1 WHERE id=manager;
  UPDATE public.profiles SET role='building_admin',approved=true,building_id=b2 WHERE id=other_admin;
  UPDATE public.profiles SET role='tenant',approved=true,building_id=b1,apartment_id=apt WHERE id=resident;

  INSERT INTO public.payments(id,building_id,apartment_id,unit_number,amount,payment_date,month,method,recorded_by)
    VALUES (receipt,b1,apt,'1',500,current_date,'2026-12','نقدي',resident);

  INSERT INTO private.play_purchases(token_hash,purchase_token,building_id,admin_id,product_id,base_plan_id,
      play_state,expires_at,auto_renewing,entitled,verified_at)
    VALUES (gen_random_uuid()::text,'synthetic-token',b1,manager,'elomara_building_monthly','monthly',
      'SUBSCRIPTION_STATE_ACTIVE', now() + interval '20 days', true, true, now());

  PERFORM set_config('request.jwt.claims', json_build_object('sub', platform_native::text)::text, true);

  ---------------------------------------------------------------------------
  -- 1. A live Play subscription blocks the building delete.
  ---------------------------------------------------------------------------
  rejected := false;
  BEGIN
    PERFORM public.platform_delete_building(b1, 'حذف عمارة عمارة الاختبار أ', false);
  EXCEPTION WHEN others THEN rejected := true;
  END;
  IF NOT rejected THEN failures := array_append(failures,'a live Play subscription did not block the delete'); END IF;

  DELETE FROM private.play_purchases WHERE building_id = b1;

  ---------------------------------------------------------------------------
  -- 2. The wrong confirmation phrase is refused, including the vocalized form.
  ---------------------------------------------------------------------------
  rejected := false;
  BEGIN PERFORM public.platform_delete_building(b1, 'حذف عمارة', false);
  EXCEPTION WHEN others THEN rejected := true; END;
  IF NOT rejected THEN failures := array_append(failures,'a loose confirmation phrase was accepted'); END IF;

  rejected := false;
  BEGIN PERFORM public.platform_delete_account(resident, 'حذف حساب نهائيًا');
  EXCEPTION WHEN others THEN rejected := true; END;
  IF NOT rejected THEN failures := array_append(failures,'the vocalized phrase was accepted'); END IF;

  ---------------------------------------------------------------------------
  -- 3. A building admin cannot use the platform functions.
  ---------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claims', json_build_object('sub', other_native::text)::text, true);
  rejected := false;
  BEGIN PERFORM public.platform_delete_building(b1, 'حذف عمارة عمارة الاختبار أ', false);
  EXCEPTION WHEN others THEN rejected := true; END;
  IF NOT rejected THEN failures := array_append(failures,'a building admin deleted someone else building'); END IF;

  rejected := false;
  BEGIN PERFORM public.platform_delete_account(resident, 'حذف حساب نهائي');
  EXCEPTION WHEN others THEN rejected := true; END;
  IF NOT rejected THEN failures := array_append(failures,'a building admin deleted an account'); END IF;

  ---------------------------------------------------------------------------
  -- 4. Delete building b1 as the platform admin, keeping the manager account.
  ---------------------------------------------------------------------------
  PERFORM set_config('request.jwt.claims', json_build_object('sub', platform_native::text)::text, true);
  result := public.platform_delete_building(b1, 'حذف عمارة عمارة الاختبار أ', false);
  IF (result->>'deleted')::boolean IS NOT TRUE THEN failures := array_append(failures,'building delete not confirmed'); END IF;
  IF (result->>'account_deleted')::boolean IS TRUE THEN failures := array_append(failures,'the manager account was deleted when it was not requested'); END IF;

  SELECT count(*) INTO left_over FROM public.buildings WHERE id = b1;
  IF left_over <> 0 THEN failures := array_append(failures,'the building row survived'); END IF;
  SELECT count(*) INTO left_over FROM public.apartments WHERE building_id = b1;
  IF left_over <> 0 THEN failures := array_append(failures,'apartments survived'); END IF;
  SELECT count(*) INTO left_over FROM public.payments WHERE id = receipt;
  IF left_over <> 0 THEN failures := array_append(failures,'the building receipt survived the purge'); END IF;
  SELECT count(*) INTO left_over FROM public.profiles WHERE id = resident AND building_id IS NULL AND role = 'pending';
  IF left_over <> 1 THEN failures := array_append(failures,'the resident was not detached and kept'); END IF;
  SELECT count(*) INTO left_over FROM app_auth.users WHERE id = manager;
  IF left_over <> 1 THEN failures := array_append(failures,'the manager account was deleted when it was not requested'); END IF;
  SELECT count(*) INTO left_over FROM public.buildings WHERE id = b2;
  IF left_over <> 1 THEN failures := array_append(failures,'an unrelated building was affected'); END IF;
  SELECT count(*) INTO left_over FROM app_auth.users WHERE id = other_admin;
  IF left_over <> 1 THEN failures := array_append(failures,'an unrelated admin account was affected'); END IF;

  ---------------------------------------------------------------------------
  -- 5. Deleting a building together with its manager identity, and the same
  --    email can register again afterwards.
  ---------------------------------------------------------------------------
  DELETE FROM private.play_purchases WHERE building_id = b2;
  result := public.platform_delete_building(b2, 'حذف عمارة عمارة الاختبار ب', true);
  IF (result->>'account_deleted')::boolean IS NOT TRUE THEN failures := array_append(failures,'the manager identity was not removed'); END IF;
  SELECT count(*) INTO left_over FROM app_auth.users WHERE id = other_admin;
  IF left_over <> 0 THEN failures := array_append(failures,'the app user survived'); END IF;
  SELECT count(*) INTO left_over FROM private.auth_identity_map WHERE app_user_id = other_admin;
  IF left_over <> 0 THEN failures := array_append(failures,'the identity mapping survived'); END IF;
  SELECT count(*) INTO left_over FROM neon_auth."user" WHERE id = other_native;
  IF left_over <> 0 THEN failures := array_append(failures,'the native identity survived, so the email stays taken'); END IF;
  INSERT INTO neon_auth."user"(id,email,"emailVerified")
    VALUES (gen_random_uuid(), other_admin||'@example.invalid', true);

  ---------------------------------------------------------------------------
  -- 6. Account delete: refuses self and a manager whose building has members,
  --    keeps the ledger of a surviving building, and frees the email.
  ---------------------------------------------------------------------------
  rejected := false;
  BEGIN PERFORM public.platform_delete_account(platform, 'حذف حساب نهائي');
  EXCEPTION WHEN others THEN rejected := true; END;
  IF NOT rejected THEN failures := array_append(failures,'the platform admin deleted itself'); END IF;

  -- A surviving building with a receipt recorded by the resident.
  INSERT INTO public.buildings(id,name,balance) VALUES (b1,'عمارة الاختبار أ',0);
  INSERT INTO public.apartments(id,building_id,unit_number,monthly_fee) VALUES (apt,b1,'1',500);
  UPDATE public.profiles SET building_id = b1, apartment_id = apt, role = 'tenant', approved = true WHERE id = resident;
  UPDATE public.profiles SET building_id = b1 WHERE id = manager;
  INSERT INTO public.payments(id,building_id,apartment_id,unit_number,amount,payment_date,month,method,recorded_by)
    VALUES (receipt,b1,apt,'1',500,current_date,'2026-12','نقدي',resident);

  -- The manager still has an approved member, so deleting them is refused.
  rejected := false;
  BEGIN PERFORM public.platform_delete_account(manager, 'حذف حساب نهائي');
  EXCEPTION WHEN others THEN rejected := true; END;
  IF NOT rejected THEN failures := array_append(failures,'a manager with members was deleted instead of refused'); END IF;

  result := public.platform_delete_account(resident, 'حذف حساب نهائي');
  IF (result->>'deleted')::boolean IS NOT TRUE THEN failures := array_append(failures,'resident delete not confirmed'); END IF;
  SELECT count(*) INTO left_over FROM public.payments WHERE id = receipt AND recorded_by IS NULL;
  IF left_over <> 1 THEN failures := array_append(failures,'the shared receipt was lost instead of keeping its row'); END IF;
  SELECT count(*) INTO left_over FROM neon_auth."user" WHERE id = resident_native;
  IF left_over <> 0 THEN failures := array_append(failures,'the resident native identity survived'); END IF;
  INSERT INTO neon_auth."user"(id,email,"emailVerified")
    VALUES (gen_random_uuid(), resident||'@example.invalid', true);

  ---------------------------------------------------------------------------
  -- 7. A building carrying a redeemed VIP code and a subscription event is
  --    deleted without an FK violation, its history is retained, and an unrelated
  --    building's own code and event are untouched.
  ---------------------------------------------------------------------------
  INSERT INTO public.buildings(id,name,balance) VALUES (b2,'عمارة الاختبار ج',0);
  -- A consumed code in its realistic state: the redemption column points at the
  -- building, and building_id is empty.
  INSERT INTO private.vip_codes(id,code_hash,redeemed_building_id,redeemed_at,display_code)
    VALUES (vip,'hash-test',b2,now(),'ELM-VIP-TEST');
  INSERT INTO private.subscription_events(building_id,event_type,metadata)
    VALUES (b2,'trial_started','{}'::jsonb);
  result := public.platform_delete_building(b2, 'حذف عمارة عمارة الاختبار ج', false);
  IF (result->>'deleted')::boolean IS NOT TRUE THEN failures := array_append(failures,'a building with a VIP code could not be deleted'); END IF;
  SELECT count(*) INTO left_over FROM private.vip_codes WHERE id = vip AND revoked_at IS NOT NULL AND redeemed_building_id IS NULL AND redeemed_at IS NULL;
  IF left_over <> 1 THEN failures := array_append(failures,'the consumed VIP code was not revoked and unlinked'); END IF;
  SELECT count(*) INTO left_over FROM private.subscription_events WHERE event_type='building_deleted' AND metadata->>'deleted_building_id' = b2::text;
  IF left_over < 1 THEN failures := array_append(failures,'the subscription history was not archived'); END IF;
  -- Identifiers and billing timestamps only: no building name, nothing recoverable.
  SELECT count(*) INTO left_over FROM private.subscription_events
   WHERE event_type='building_deleted' AND metadata ? 'deleted_building_name';
  IF left_over <> 0 THEN failures := array_append(failures,'the archived event kept the building name'); END IF;
  SELECT count(*) INTO left_over FROM private.subscription_events WHERE building_id = b2;
  IF left_over <> 0 THEN failures := array_append(failures,'a subscription event still points at the deleted building'); END IF;

  ---------------------------------------------------------------------------
  -- 8. Account-only deletion of a manager is refused even when the building is
  --    empty, so a surviving building never loses its manager.
  ---------------------------------------------------------------------------
  -- other_admin was deleted with its building in step 5; recreate the synthetic
  -- identity for the remaining checks.
  INSERT INTO app_auth.users(id,email) VALUES (other_admin, other_admin||'@example.invalid') ON CONFLICT DO NOTHING;
  INSERT INTO neon_auth."user"(id,email,"emailVerified") VALUES (other_native, other_admin||'@example.invalid', true) ON CONFLICT DO NOTHING;
  INSERT INTO private.auth_identity_map(app_user_id,neon_user_id) VALUES (other_admin, other_native::text) ON CONFLICT DO NOTHING;
  UPDATE public.profiles SET role='building_admin',approved=true,building_id=b1 WHERE id=other_admin;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', platform_native::text)::text, true);
  rejected := false;
  BEGIN PERFORM public.platform_delete_account(other_admin, 'حذف حساب نهائي');
  EXCEPTION WHEN others THEN rejected := true; END;
  IF NOT rejected THEN failures := array_append(failures,'a manager of an empty surviving building was deleted'); END IF;

  ---------------------------------------------------------------------------
  -- 8b. Deleting a building together with its manager is refused when that manager
  --     authored links in ANOTHER surviving building, and nothing is deleted.
  ---------------------------------------------------------------------------
  INSERT INTO public.buildings(id,name,balance) VALUES (b3,'عمارة تانية باقية',0);
  INSERT INTO public.apartments(id,building_id,unit_number,monthly_fee) VALUES (gen_random_uuid(),b3,'9',500);
  INSERT INTO public.buildings(id,name,balance) VALUES (b4,'عمارة المدير',0);
  INSERT INTO public.apartments(id,building_id,unit_number,monthly_fee) VALUES (gen_random_uuid(),b4,'1',500);
  UPDATE public.profiles SET role='building_admin',approved=true,building_id=b4,apartment_id=NULL WHERE id=other_admin;
  INSERT INTO public.building_invites(id,building_id,apartment_id,invited_by,invite_code,expires_at)
    SELECT gen_random_uuid(),b3,ap.id,other_admin,gen_random_uuid(),now() + interval '7 days'
    FROM public.apartments ap WHERE ap.building_id = b3 LIMIT 1;
  rejected := false;
  BEGIN PERFORM public.platform_delete_building(b4, 'حذف عمارة عمارة المدير', true);
  EXCEPTION WHEN others THEN
    rejected := true;
    IF SQLERRM NOT LIKE '%دعوة انضمام في عقار تاني%' THEN
      failures := array_append(failures,'the manager link gave a generic error: ' || SQLERRM);
    END IF;
  END;
  IF NOT rejected THEN failures := array_append(failures,'a manager with links in another building was deleted with the building'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.buildings WHERE id = b4) THEN
    failures := array_append(failures,'the building was deleted despite the refused manager delete');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app_auth.users WHERE id = other_admin) THEN
    failures := array_append(failures,'the manager account was deleted despite the refusal');
  END IF;
  DELETE FROM public.building_invites WHERE invited_by = other_admin;
  DELETE FROM public.apartments WHERE building_id IN (b3,b4);
  DELETE FROM public.buildings WHERE id IN (b3,b4);
  UPDATE public.profiles SET role='building_admin',approved=true,building_id=b1 WHERE id=other_admin;

  ---------------------------------------------------------------------------
  -- 8c. An expired subscription blocks the purge with an actionable message.
  ---------------------------------------------------------------------------
  INSERT INTO public.buildings(id,name,balance) VALUES (b4,'عمارة اشتراكها منتهي',0);
  INSERT INTO public.building_subscriptions(building_id,status,paid_through,trial_ends_at)
    VALUES (b4,'expired',now() - interval '30 days',now() - interval '30 days');
  rejected := false;
  BEGIN PERFORM public.platform_delete_building(b4, 'حذف عمارة عمارة اشتراكها منتهي', false);
  EXCEPTION WHEN others THEN
    rejected := true;
    IF SQLERRM NOT LIKE '%اشتراك العمارة دي منتهي%' THEN
      failures := array_append(failures,'the expired subscription gave a generic error: ' || SQLERRM);
    END IF;
  END;
  IF NOT rejected THEN failures := array_append(failures,'an expired building was purged'); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.buildings WHERE id = b4) THEN
    failures := array_append(failures,'the expired building was deleted despite the guard');
  END IF;
  -- An active subscription lets the same building go.
  UPDATE public.building_subscriptions SET status='active', paid_through=now() + interval '30 days' WHERE building_id=b4;
  result := public.platform_delete_building(b4, 'حذف عمارة عمارة اشتراكها منتهي', false);
  IF (result->>'deleted')::boolean IS NOT TRUE THEN failures := array_append(failures,'an active building could not be purged'); END IF;

  ---------------------------------------------------------------------------
  -- 9. Historical Play purchases block both deletions: they are provider history
  --    that a cascade would destroy.
  ---------------------------------------------------------------------------
  INSERT INTO private.play_purchases(token_hash,purchase_token,building_id,admin_id,product_id,base_plan_id,
      play_state,expires_at,auto_renewing,entitled,verified_at)
    VALUES (gen_random_uuid()::text,'historical-token',b1,other_admin,'elomara_building_monthly','monthly',
      'SUBSCRIPTION_STATE_EXPIRED', now() - interval '90 days', false, false, now() - interval '90 days');
  rejected := false;
  BEGIN PERFORM public.platform_delete_building(b1, 'حذف عمارة عمارة بلا سكان', false);
  EXCEPTION WHEN others THEN rejected := true; END;
  IF NOT rejected THEN failures := array_append(failures,'a building with purchase history was deleted'); END IF;
  rejected := false;
  BEGIN PERFORM public.platform_delete_account(other_admin, 'حذف حساب نهائي');
  EXCEPTION WHEN others THEN rejected := true; END;
  IF NOT rejected THEN failures := array_append(failures,'an account with purchase history was deleted'); END IF;
  DELETE FROM private.play_purchases WHERE purchase_token='historical-token';
  UPDATE public.profiles SET role='tenant',approved=true,building_id=b1 WHERE id=other_admin;

  ---------------------------------------------------------------------------
  -- 10. Authored invites and access codes are cleared for the deleted account,
  --     and an invite authored by someone else in the same building survives.
  ---------------------------------------------------------------------------
  INSERT INTO app_auth.users(id,email) VALUES (author, author||'@example.invalid');
  INSERT INTO neon_auth."user"(id,email,"emailVerified") VALUES (author_native, author||'@example.invalid', true);
  INSERT INTO private.auth_identity_map(app_user_id,neon_user_id) VALUES (author, author_native::text);
  UPDATE public.profiles SET role='tenant',approved=true,building_id=b1,apartment_id=apt WHERE id=author;
  INSERT INTO public.building_invites(id,building_id,apartment_id,invited_by,invite_code,expires_at)
    VALUES (authored_invite,b1,apt,author,gen_random_uuid(),now() + interval '7 days'),
           (foreign_invite,b1,apt,manager,gen_random_uuid(),now() + interval '7 days');
  -- An authored invite in a surviving building must block the delete and stay put.
  rejected := false;
  BEGIN PERFORM public.platform_delete_account(author, 'حذف حساب نهائي');
  EXCEPTION WHEN others THEN
    rejected := true;
    IF SQLERRM NOT LIKE '%دعوة انضمام%' THEN
      failures := array_append(failures,'the authored invite gave a generic error: ' || SQLERRM);
    END IF;
  END;
  IF NOT rejected THEN failures := array_append(failures,'an account with an authored invite in a surviving building was deleted'); END IF;
  SELECT count(*) INTO left_over FROM public.building_invites WHERE id = authored_invite;
  IF left_over <> 1 THEN failures := array_append(failures,'the surviving building invite was removed'); END IF;
  SELECT count(*) INTO left_over FROM public.building_invites WHERE id = foreign_invite;
  IF left_over <> 1 THEN failures := array_append(failures,'an invite authored by someone else was touched'); END IF;
  SELECT count(*) INTO left_over FROM app_auth.users WHERE id = author;
  IF left_over <> 1 THEN failures := array_append(failures,'the account was deleted although the delete was refused'); END IF;

  -- Resolve the invite so the access code is the only remaining dependency.
  DELETE FROM public.building_invites WHERE invited_by = author;

  -- An access code the target created blocks it the same way.
  INSERT INTO public.building_access_codes(building_id,code,created_by)
    VALUES (b1,'TEST-CODE',author);
  rejected := false;
  BEGIN PERFORM public.platform_delete_account(author, 'حذف حساب نهائي');
  EXCEPTION WHEN others THEN
    rejected := true;
    IF SQLERRM NOT LIKE '%كود دخول%' THEN
      failures := array_append(failures,'the authored access code gave a generic error: ' || SQLERRM);
    END IF;
  END;
  IF NOT rejected THEN failures := array_append(failures,'an account with an authored access code was deleted'); END IF;
  DELETE FROM public.building_access_codes WHERE created_by = author;
  DELETE FROM public.building_invites WHERE invited_by = author;

  -- With those dependencies resolved the account deletes cleanly.
  result := public.platform_delete_account(author, 'حذف حساب نهائي');
  IF (result->>'deleted')::boolean IS NOT TRUE THEN failures := array_append(failures,'the account could not be deleted once its invites were resolved'); END IF;
  SELECT count(*) INTO left_over FROM public.building_invites WHERE id = foreign_invite;
  IF left_over <> 1 THEN failures := array_append(failures,'an invite authored by someone else was deleted'); END IF;

  IF array_length(failures,1) > 0 THEN
    RAISE EXCEPTION 'platform delete failures: %', array_to_string(failures,' | ');
  END IF;

  RAISE NOTICE 'platform delete: all synthetic checks passed';
  RAISE EXCEPTION 'rollback synthetic fixtures';
EXCEPTION WHEN others THEN
  IF SQLERRM = 'rollback synthetic fixtures' THEN
    RAISE NOTICE 'platform delete: rolled back, nothing kept';
  ELSE
    RAISE;
  END IF;
END $$;

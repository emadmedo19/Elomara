-- Server-side denial matrix for the platform deletion controls.
--
-- Emad is the only platform owner. These functions must refuse every other
-- privilege class even when called directly against the database, with no UI in
-- the way. Each case runs in its own transaction and rolls back.
--
--   psql "$ISOLATED_DATABASE_URL" -v ON_ERROR_STOP=1 -f neon/tests/sql/platform-delete-denial.sql

\set ON_ERROR_STOP on

-- Fixtures: the owner, a building admin, an approved resident, a pending user,
-- a disabled user, and an ordinary approved owner-role user (the closest thing to
-- staff: it reads its own building but owns nothing).
BEGIN;
DELETE FROM private.platform_owners WHERE neon_user_id LIKE 'dddddddd-%';
DELETE FROM private.auth_identity_map WHERE app_user_id::text LIKE '99999999-%';
DELETE FROM neon_auth."user" WHERE email LIKE 'deny-%@example.invalid';
DELETE FROM app_auth.users WHERE email LIKE 'deny-%@example.invalid';
INSERT INTO app_auth.users(id,email) VALUES
  ('99999999-0000-0000-0000-00000000000a','deny-owner@example.invalid'),
  ('99999999-0000-0000-0000-00000000000b','deny-manager@example.invalid'),
  ('99999999-0000-0000-0000-00000000000c','deny-resident@example.invalid'),
  ('99999999-0000-0000-0000-00000000000d','deny-pending@example.invalid'),
  ('99999999-0000-0000-0000-00000000000e','deny-disabled@example.invalid'),
  ('99999999-0000-0000-0000-00000000000f','deny-staff@example.invalid');
INSERT INTO neon_auth."user"(id,email,"emailVerified") VALUES
  ('dddddddd-0000-0000-0000-00000000000a','deny-owner@example.invalid',true),
  ('dddddddd-0000-0000-0000-00000000000b','deny-manager@example.invalid',true),
  ('dddddddd-0000-0000-0000-00000000000c','deny-resident@example.invalid',true),
  ('dddddddd-0000-0000-0000-00000000000d','deny-pending@example.invalid',true),
  ('dddddddd-0000-0000-0000-00000000000e','deny-disabled@example.invalid',true),
  ('dddddddd-0000-0000-0000-00000000000f','deny-staff@example.invalid',true);
INSERT INTO private.auth_identity_map(app_user_id,neon_user_id) VALUES
  ('99999999-0000-0000-0000-00000000000a','dddddddd-0000-0000-0000-00000000000a'),
  ('99999999-0000-0000-0000-00000000000b','dddddddd-0000-0000-0000-00000000000b'),
  ('99999999-0000-0000-0000-00000000000c','dddddddd-0000-0000-0000-00000000000c'),
  ('99999999-0000-0000-0000-00000000000d','dddddddd-0000-0000-0000-00000000000d'),
  ('99999999-0000-0000-0000-00000000000e','dddddddd-0000-0000-0000-00000000000e'),
  ('99999999-0000-0000-0000-00000000000f','dddddddd-0000-0000-0000-00000000000f');
INSERT INTO private.platform_owners(neon_user_id) VALUES ('dddddddd-0000-0000-0000-00000000000a');
UPDATE public.profiles SET role='building_admin',approved=true WHERE id='99999999-0000-0000-0000-00000000000b';
UPDATE public.profiles SET role='tenant',approved=true WHERE id='99999999-0000-0000-0000-00000000000c';
UPDATE public.profiles SET role='pending',approved=false WHERE id='99999999-0000-0000-0000-00000000000d';
UPDATE public.profiles SET role='tenant',approved=true,disabled_at=now() WHERE id='99999999-0000-0000-0000-00000000000e';
UPDATE public.profiles SET role='owner',approved=true WHERE id='99999999-0000-0000-0000-00000000000f';
COMMIT;

-- Each block: the caller is authenticated with that person's Neon identity, and
-- every call must raise. A pass is "refused"; anything else is a failure.
DO $$
DECLARE
  cases text[][] := ARRAY[
    ['99999999-0000-0000-0000-00000000000b','dddddddd-0000-0000-0000-00000000000b','building admin'],
    ['99999999-0000-0000-0000-00000000000c','dddddddd-0000-0000-0000-00000000000c','approved resident'],
    ['99999999-0000-0000-0000-00000000000d','dddddddd-0000-0000-0000-00000000000d','pending user'],
    ['99999999-0000-0000-0000-00000000000e','dddddddd-0000-0000-0000-00000000000e','disabled user'],
    ['99999999-0000-0000-0000-00000000000f','dddddddd-0000-0000-0000-00000000000f','approved owner-role staff']
  ];
  c text[];
  failures text[] := '{}';
  denied boolean;
  b uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.buildings(id,name,balance) VALUES (b,'عمارة المنع',0);

  FOREACH c SLICE 1 IN ARRAY cases LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', c[2])::text, true);

    denied := false;
    BEGIN PERFORM public.platform_delete_building(b, 'حذف عمارة عمارة المنع', false);
    EXCEPTION WHEN others THEN denied := true; END;
    IF NOT denied THEN failures := array_append(failures, c[3] || ': platform_delete_building allowed'); END IF;

    denied := false;
    BEGIN PERFORM public.platform_delete_account(c[1]::uuid, 'حذف حساب نهائي');
    EXCEPTION WHEN others THEN denied := true; END;
    IF NOT denied THEN failures := array_append(failures, c[3] || ': platform_delete_account allowed'); END IF;

    denied := false;
    BEGIN PERFORM public.platform_list_accounts();
    EXCEPTION WHEN others THEN denied := true; END;
    IF NOT denied THEN failures := array_append(failures, c[3] || ': platform_list_accounts allowed'); END IF;

    -- The private helpers are closed at the grant level, so they are checked in
    -- the role-switched block below; the database owner bypasses REVOKE.

    RAISE NOTICE 'refused for %', c[3];
  END LOOP;

  -- Stale session: the device still holds a valid Neon token for a user whose
  -- application identity was deleted, so the identity mapping is gone and
  -- app_auth.user_id() resolves to nothing. (The map has a foreign key to
  -- app_auth.users, so a dangling map row cannot exist; deletion removes both.)
  INSERT INTO neon_auth."user"(id,email,"emailVerified") VALUES
    ('dddddddd-0000-0000-0000-0000000000aa','deny-stale@example.invalid',true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub','dddddddd-0000-0000-0000-0000000000aa')::text, true);
  denied := false;
  BEGIN PERFORM public.platform_delete_building(b, 'حذف عمارة عمارة المنع', false);
  EXCEPTION WHEN others THEN denied := true; END;
  IF NOT denied THEN failures := array_append(failures,'stale session: platform_delete_building allowed'); END IF;
  denied := false;
  BEGIN PERFORM public.platform_list_accounts();
  EXCEPTION WHEN others THEN denied := true; END;
  IF NOT denied THEN failures := array_append(failures,'stale session: platform_list_accounts allowed'); END IF;
  RAISE NOTICE 'refused for a stale session';

  -- A banned account resolves to no identity either.
  UPDATE app_auth.users SET banned_until='infinity' WHERE id='99999999-0000-0000-0000-00000000000f';
  PERFORM set_config('request.jwt.claims', json_build_object('sub','dddddddd-0000-0000-0000-00000000000f')::text, true);
  denied := false;
  BEGIN PERFORM public.platform_delete_building(b, 'حذف عمارة عمارة المنع', false);
  EXCEPTION WHEN others THEN denied := true; END;
  IF NOT denied THEN failures := array_append(failures,'banned account: platform_delete_building allowed'); END IF;
  RAISE NOTICE 'refused for a banned account';

  -- No identity at all.
  PERFORM set_config('request.jwt.claims', '', true);
  denied := false;
  BEGIN PERFORM public.platform_delete_building(b, 'حذف عمارة عمارة المنع', false);
  EXCEPTION WHEN others THEN denied := true; END;
  IF NOT denied THEN failures := array_append(failures,'no identity: platform_delete_building allowed'); END IF;
  denied := false;
  BEGIN PERFORM public.platform_list_accounts();
  EXCEPTION WHEN others THEN denied := true; END;
  IF NOT denied THEN failures := array_append(failures,'no identity: platform_list_accounts allowed'); END IF;
  RAISE NOTICE 'refused with no identity';

  -- The building must still be there after all of that.
  IF NOT EXISTS (SELECT 1 FROM public.buildings WHERE id=b) THEN
    failures := array_append(failures,'the building was deleted by a refused caller');
  END IF;

  IF array_length(failures,1) > 0 THEN
    RAISE EXCEPTION 'denial matrix failures: %', array_to_string(failures,' | ');
  END IF;
  RAISE NOTICE 'denial matrix: every non-owner class was refused';
  RAISE EXCEPTION 'rollback denial fixtures';
EXCEPTION WHEN others THEN
  IF SQLERRM = 'rollback denial fixtures' THEN
    RAISE NOTICE 'denial matrix: rolled back, nothing kept';
  ELSE
    RAISE;
  END IF;
END $$;

-- The owner is the only caller that works.
BEGIN;
SELECT set_config('request.jwt.claims', json_build_object('sub','dddddddd-0000-0000-0000-00000000000a')::text, true);
SET LOCAL ROLE authenticated;
SELECT case when count(*) >= 1 then 'PASS the owner can list accounts'
            else 'FAIL the owner could not list accounts' end as result
  from public.platform_list_accounts();
ROLLBACK;

-- The private helpers are refused to a real client role, not only by grant lookup.
BEGIN;
SELECT set_config('request.jwt.claims', json_build_object('sub','dddddddd-0000-0000-0000-00000000000b')::text, true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE denied boolean;
BEGIN
  denied := false;
  BEGIN PERFORM private.is_platform_owner();
  EXCEPTION WHEN others THEN denied := true; RAISE NOTICE 'PASS owner check refused: %', SQLERRM; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL a client called the owner check'; END IF;

  denied := false;
  BEGIN PERFORM private.delete_app_identity('99999999-0000-0000-0000-00000000000c'::uuid);
  EXCEPTION WHEN others THEN denied := true; RAISE NOTICE 'PASS identity helper refused: %', SQLERRM; END;
  IF NOT denied THEN RAISE EXCEPTION 'FAIL a client called the identity helper'; END IF;
END $$;
ROLLBACK;

-- Role-level grants: nothing is open to anon or to the service role, and the
-- private helpers are closed to clients entirely.
SELECT case when has_function_privilege('anon','public.platform_delete_building(uuid,text,boolean)','execute')
            then 'FAIL anon can call the platform delete' else 'PASS anon cannot call it' end as result;
SELECT case when has_function_privilege('service_role','public.platform_delete_building(uuid,text,boolean)','execute')
            then 'FAIL the service role can call the platform delete' else 'PASS the service role cannot call it' end as result;
SELECT case when has_function_privilege('authenticated','private.is_platform_owner()','execute')
            then 'FAIL clients can call the owner check' else 'PASS clients cannot call it' end as result;

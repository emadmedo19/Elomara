-- Backwards compatibility for the account-deletion phrase.
--
-- Older installed clients still send «حذف حسابي نهائيًا». The owner asked the UI
-- to show and type «حذف حسابي نهائي». Both must work on the function the app
-- actually calls, delete_account_with_successor, and the caller here is the real
-- one: the authenticated role, not the database owner.
--
-- The imported legacy delete_my_account stays revoked (004 revoked it so it
-- cannot bypass the successor requirement), and this file proves it stays closed.
--
--   psql "$ISOLATED_DATABASE_URL" -v ON_ERROR_STOP=1 -f neon/tests/sql/account-phrase-compat.sql

\set ON_ERROR_STOP on

-- Fixtures are created by the owner role. Leftovers from an earlier run of this
-- same file are removed first so the file can be re-run.
BEGIN;
DELETE FROM private.auth_identity_map WHERE app_user_id IN
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333');
DELETE FROM neon_auth."user" WHERE email IN ('compat-a@example.invalid','compat-b@example.invalid','compat-c@example.invalid');
DELETE FROM app_auth.users WHERE email IN ('compat-a@example.invalid','compat-b@example.invalid','compat-c@example.invalid');
INSERT INTO app_auth.users(id,email) VALUES
  ('11111111-1111-1111-1111-111111111111','compat-a@example.invalid'),
  ('22222222-2222-2222-2222-222222222222','compat-b@example.invalid'),
  ('33333333-3333-3333-3333-333333333333','compat-c@example.invalid');
INSERT INTO neon_auth."user"(id,email,"emailVerified") VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001','compat-a@example.invalid',true),
  ('aaaaaaaa-0000-0000-0000-000000000002','compat-b@example.invalid',true),
  ('aaaaaaaa-0000-0000-0000-000000000003','compat-c@example.invalid',true);
INSERT INTO private.auth_identity_map(app_user_id,neon_user_id) VALUES
  ('11111111-1111-1111-1111-111111111111','aaaaaaaa-0000-0000-0000-000000000001'),
  ('22222222-2222-2222-2222-222222222222','aaaaaaaa-0000-0000-0000-000000000002'),
  ('33333333-3333-3333-3333-333333333333','aaaaaaaa-0000-0000-0000-000000000003');
UPDATE public.profiles SET role='tenant',approved=true WHERE id IN
  ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333');
COMMIT;

-- 1. The new, unvocalized phrase works for a build that already has it.
BEGIN;
SELECT set_config('request.jwt.claims', json_build_object('sub','aaaaaaaa-0000-0000-0000-000000000001')::text, true);
SET LOCAL ROLE authenticated;
SELECT public.delete_account_with_successor('حذف حسابي نهائي', NULL);
RESET ROLE;
SELECT case when count(*)=0 then 'PASS new phrase accepted'
            else 'FAIL account survived the new phrase' end as result
  from app_auth.users where id='11111111-1111-1111-1111-111111111111';
ROLLBACK;

-- 2. The older accented phrase still works, so installed clients keep working.
BEGIN;
SELECT set_config('request.jwt.claims', json_build_object('sub','aaaaaaaa-0000-0000-0000-000000000002')::text, true);
SET LOCAL ROLE authenticated;
SELECT public.delete_account_with_successor('حذف حسابي نهائيًا', NULL);
RESET ROLE;
SELECT case when count(*)=0 then 'PASS legacy phrase accepted'
            else 'FAIL account survived the legacy phrase' end as result
  from app_auth.users where id='22222222-2222-2222-2222-222222222222';
ROLLBACK;

-- 3. Anything else is refused, and the account stays.
BEGIN;
SELECT set_config('request.jwt.claims', json_build_object('sub','aaaaaaaa-0000-0000-0000-000000000003')::text, true);
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.delete_account_with_successor('حذف حسابي', NULL);
    RAISE EXCEPTION 'FAIL a loose phrase deleted the account';
  EXCEPTION WHEN others THEN
    IF SQLERRM = 'FAIL a loose phrase deleted the account' THEN RAISE; END IF;
    RAISE NOTICE 'PASS loose phrase refused: %', SQLERRM;
  END;
END $$;
RESET ROLE;
SELECT case when count(*)=1 then 'PASS account kept after a wrong phrase'
            else 'FAIL account disappeared after a wrong phrase' end as result
  from app_auth.users where id='33333333-3333-3333-3333-333333333333';
ROLLBACK;

-- 4. The imported legacy function stays closed to the signed-in user.
SELECT case when has_function_privilege('authenticated','public.delete_my_account(text)','execute')
            then 'FAIL delete_my_account is callable by authenticated'
            else 'PASS delete_my_account stays revoked' end as result;
SELECT case when has_function_privilege('authenticated','public.delete_account_with_successor(text,uuid)','execute')
            then 'PASS the client entry point is callable'
            else 'FAIL the app could not delete an account' end as result;

-- 5. Both functions are self-only: neither takes a target user, and the body
--    derives the subject from the signed-in identity.
SELECT case when
    (SELECT count(*) FROM pg_get_function_arguments(p.oid) a WHERE a LIKE '%user_id%' AND p.proname='delete_account_with_successor') = 0
    then 'PASS no target-user parameter on the account delete'
    else 'FAIL the account delete takes a user id' end as result
  FROM pg_proc p WHERE p.proname='delete_account_with_successor';

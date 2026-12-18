import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// The migration is applied to a live database by hand, so these checks guard the
// properties that must never regress: who may call the functions, what they
// refuse, and that a building's children go before the building row.
const sql = await readFile(new URL('../migrations/043_platform_delete_controls.sql', import.meta.url), 'utf8');

const body = (qualified) => {
  const start = sql.indexOf(`CREATE OR REPLACE FUNCTION ${qualified}(`);
  assert.ok(start > -1, `${qualified} is missing`);
  const end = sql.indexOf('END; $$;', start);
  assert.ok(end > start, `${qualified} has no closing body`);
  return sql.slice(start, end);
};

const building = body('public.platform_delete_building');
const account = body('public.platform_delete_account');
const identity = body('private.delete_app_identity');
const identityOwner = body('private.is_platform_owner');

test('both platform functions are security definer with an empty search_path', () => {
  for (const fn of [building, account, identity]) {
    assert.match(fn, /SECURITY DEFINER/);
    assert.match(fn, /SET search_path=''/);
  }
});

test('only a platform owner may delete, and the check is the live identity path', () => {
  for (const fn of [building, account]) {
    assert.match(fn, /IF NOT private\.is_platform_owner\(\) THEN/);
  }
  // The owner comes from private.platform_owners through the identity map, which is
  // the same path platform_subscription_admin uses. No role value is involved.
  assert.match(identityOwner, /FROM private\.platform_owners o/);
  assert.match(identityOwner, /JOIN private\.auth_identity_map m ON m\.neon_user_id = o\.neon_user_id/);
  assert.match(identityOwner, /IF to_regclass\('private\.platform_owners'\) IS NULL THEN RETURN false; END IF;/);
  assert.doesNotMatch(sql, /super_admin/);
});

test('the caller must type the exact confirmation phrase', () => {
  assert.match(building, /confirmation IS DISTINCT FROM 'حذف عمارة ' \|\| b\.name/);
  assert.match(account, /confirmation IS DISTINCT FROM 'حذف حساب نهائي'/);
});

test('an account cannot be deleted by itself and another platform owner is protected', () => {
  assert.match(account, /target_user_id = app_auth\.user_id\(\)/);
  assert.match(account, /FROM private\.platform_owners o/);
  assert.match(account, /لا يمكن حذف حساب مدير المنصة/);
});

test('any Play purchase blocks both deletions, so provider history survives', () => {
  // Not only a live subscription: the rows cascade with the building or the admin,
  // so even a historical purchase must stop the delete.
  for (const fn of [building, account]) {
    assert.match(fn, /private\.play_purchases/);
    assert.match(fn, /SELECT count\(\*\) INTO paid_subscription FROM private\.play_purchases pp/);
    assert.match(fn, /Google Play/);
  }
  assert.doesNotMatch(building, /pp\.entitled OR pp\.auto_renewing/);
});

test('an account-only delete never orphans a surviving building', () => {
  assert.match(account, /target\.role = 'building_admin' AND target\.building_id IS NOT NULL/);
  assert.match(account, /انقل إدارة العمارة/);
  assert.doesNotMatch(account, /other_members > 0/);
});

test('authored invites and access codes refuse the delete instead of changing other buildings', () => {
  assert.doesNotMatch(account, /DELETE FROM public\.building_invites/);
  assert.doesNotMatch(account, /DELETE FROM public\.building_access_codes/);
  // Centralised in the shared identity path, so every caller enforces it.
  assert.match(identity, /FROM public\.building_invites i[\s\S]*WHERE i\.invited_by = target_user_id/);
  assert.match(identity, /FROM public\.building_access_codes c[\s\S]*WHERE c\.created_by = target_user_id/);
  assert.match(identity, /دعوة انضمام/);
  assert.match(identity, /كود دخول/);
  // A manager deleted together with a building is preflighted too.
  assert.match(building, /i\.invited_by = manager_id AND i\.building_id <> b\.id/);
  assert.match(building, /c\.created_by = manager_id AND c\.building_id <> b\.id/);
});

test('no check references a column the hosted VIP table does not have', () => {
  // The hosted private.vip_codes columns are id, code_hash, created_at, redeemed_at,
  // redeemed_building_id, revoked_at, display_code, paused, deleted_at.
  assert.ok(!sql.includes('v.building_id'), 'a check references a column the hosted table does not have');
  assert.ok(!sql.includes('vip_codes v WHERE v.building_id'));
});

test('the archived subscription event keeps identifiers only', () => {
  assert.match(building, /'deleted_building_id',b\.id,'deleted_by',app_auth\.user_id\(\)/);
  assert.doesNotMatch(building, /deleted_building_name/);
});

test('the building purge clears the subscription references that block the delete', () => {
  assert.match(building, /INSERT INTO private\.subscription_events/);
  assert.match(building, /UPDATE private\.vip_codes SET revoked_at = coalesce\(revoked_at, now\(\)\), redeemed_at = NULL, redeemed_building_id = NULL/);
  assert.match(building, /UPDATE private\.subscription_events SET metadata = metadata \|\| jsonb_build_object\('deleted_building_id', b\.id\), building_id = NULL/);
  // Order matters: the VIP rows are cleared before the building row goes.
  assert.ok(building.indexOf('UPDATE private.vip_codes') < building.indexOf('DELETE FROM public.buildings'));
});

test('a manager who still runs another building keeps the account', () => {
  assert.match(building, /delete_manager_account AND manager_id IS NOT NULL/);
  assert.match(building, /manager_has_other_building/);
  assert.match(building, /'account_kept', delete_manager_account AND NOT account_deleted/);
});

test('building children are deleted before the building row', () => {
  const order = [
    'DELETE FROM public.historical_monthly_allocations',
    'DELETE FROM public.payments',
    'DELETE FROM public.expenses',
    'DELETE FROM public.maintenance_tickets',
    'DELETE FROM public.announcements',
    'DELETE FROM public.building_polls',
    'DELETE FROM public.exceptional_collections',
    'UPDATE public.profiles SET building_id = NULL',
    'DELETE FROM public.apartments',
    'DELETE FROM public.buildings',
  ];
  let previous = -1;
  for (const step of order) {
    const at = building.indexOf(step);
    assert.ok(at > previous, `${step} is out of order`);
    previous = at;
  }
});

test('deleting an identity removes the native user so the email can register again', () => {
  assert.match(identity, /DELETE FROM neon_auth\."user" WHERE id::text = native_id/);
  assert.match(identity, /DELETE FROM app_auth\.users WHERE id = target_user_id/);
  assert.match(identity, /DELETE FROM public\.push_devices/);
});

test('the account listing is owner-only and returns the caller flags', () => {
  assert.match(sql, /FUNCTION public\.platform_list_accounts\(\)/);
  assert.match(sql, /is_self boolean, is_platform_owner boolean/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.platform_list_accounts\(\) FROM PUBLIC, anon;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.platform_list_accounts\(\) TO authenticated;/);
});

test('the identity helper is not callable by clients and the platform functions are', () => {
  assert.match(sql, /REVOKE ALL ON FUNCTION private\.delete_app_identity\(uuid\) FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /REVOKE ALL ON FUNCTION private\.is_platform_owner\(\) FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.platform_delete_building\(uuid,text,boolean\) FROM PUBLIC, anon;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.platform_delete_building\(uuid,text,boolean\) TO authenticated;/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.platform_delete_account\(uuid,text\) FROM PUBLIC, anon;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.platform_delete_account\(uuid,text\) TO authenticated;/);
  assert.doesNotMatch(sql, /GRANT EXECUTE ON FUNCTION public\.platform_delete[^;]* TO (anon|PUBLIC)/);
});

test('the existing platform panel guard is untouched', async () => {
  // The panel Emad already had is gated by platform_subscription_admin, which
  // checks private.platform_owners through the identity map. This change must not
  // redefine, weaken or replace it.
  const vip = await readFile(new URL('../migrations/035_manage_vip_codes.sql', import.meta.url), 'utf8');
  assert.match(vip, /FROM private\.platform_owners o JOIN private\.auth_identity_map m ON m\.neon_user_id=o\.neon_user_id WHERE m\.app_user_id=app_auth\.user_id\(\)/);
  assert.match(vip, /IF app_auth\.user_id\(\) IS NULL OR NOT v_owner THEN RAISE EXCEPTION/);
  assert.doesNotMatch(sql, /CREATE OR REPLACE FUNCTION public\.platform_subscription_admin/);
});

test('the panel and the delete actions are shown from the server answer only', async () => {
  const view = await readFile(new URL('../../src/components/MoreView.tsx', import.meta.url), 'utf8');
  // The panel entry exists only when the owner RPC returned a summary.
  assert.ok(view.includes("ownerSummary ? [{ id: 'platform-subscriptions'"),
    'the panel entry is not driven by the server summary');
  // No client-side identity check decides this: no email comparison in the view,
  // and no role comparison gates the panel.
  assert.ok(!/email\s*===\s*['"]/.test(view), 'the view compares an email');
  assert.ok(!/role\s*===\s*'super_admin'/.test(view), 'the view gates on a role');
});

test('these actions notify nobody: no user notice, only private audit', async () => {
  // No insert into the user notification table anywhere in the migration.
  assert.doesNotMatch(sql, /INSERT INTO public\.app_notifications/i);
  assert.doesNotMatch(sql, /notify_|push_devices\s+VALUES/i);
  // The only insert is the private audit row.
  const inserts = [...sql.matchAll(/INSERT INTO ([a-z_.]+)/gi)].map(m => m[1]);
  assert.deepEqual([...new Set(inserts)], ['private.subscription_events']);

  // The panel shows the result on the owner own screen and calls no notification or
  // broadcast service.
  const view = await readFile(new URL('../../src/components/MoreView.tsx', import.meta.url), 'utf8');
  for (const bad of ['app_notifications', 'sendPush', 'notify', 'broadcast', 'toast']) {
    assert.ok(!view.includes(bad), `the panel references ${bad}`);
  }
});

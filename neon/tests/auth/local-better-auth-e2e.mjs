// No-cost, local proof of the two auth behaviours the deletion feature depends on.
//
// Better Auth is the engine behind Neon's Managed Better Auth, so running it here
// against a throwaway PostgreSQL shows what the engine does with synthetic users.
// It is a proxy for the hosted service, not a replacement: Neon adds its own JWT
// and JWKS layer, email delivery and an auth proxy in front of this engine, and
// those parts stay unverified until an authorised, no-cost Neon environment exists.
//
// What it proves:
//   1. a session cookie stops resolving once the identity is deleted;
//   2. the same email can register again after deletion;
//   3. the new account still rejects a wrong password.
//
// Run it (needs a local PostgreSQL and `npm i better-auth pg`):
//   node neon/tests/auth/local-better-auth-e2e.mjs
//
// Synthetic only: the email is @example.invalid and the database is disposable.
import { betterAuth } from 'better-auth';
import { Pool } from 'pg';

const pool = new Pool({
  host: process.env.PGHOST || '/tmp/pg',
  port: Number(process.env.PGPORT || 55432),
  user: process.env.PGUSER || 'postgres',
  database: process.env.PGDATABASE || 'ba_test',
});

const auth = betterAuth({
  database: pool,
  secret: process.env.BETTER_AUTH_SECRET || 'local-only-secret-for-synthetic-tests-0123456789',
  baseURL: 'http://127.0.0.1:8787',
  emailAndPassword: { enabled: true, requireEmailVerification: false },
});

const email = 'synthetic-e2e@example.invalid';
const password = 'Synthetic-Password-1';
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' :: ' + detail : ''}`);
};

await pool.query('delete from session; delete from account; delete from "user"; delete from verification;');

const signUp = await auth.api.signUpEmail({ body: { email, password, name: 'Synthetic' }, asResponse: true });
const cookie = (signUp.headers.getSetCookie?.() ?? []).map(c => c.split(';')[0]).join('; ');
check('sign up creates a session cookie', signUp.status === 200 && cookie.length > 0, `status ${signUp.status}`);

const first = await auth.api.getSession({ headers: new Headers({ cookie }) });
check('the session resolves before deletion', Boolean(first?.user?.email), first?.user?.email);

// The same order platform_delete_account uses: sessions, credentials, then the
// identity row.
const userId = first?.user?.id;
await pool.query('delete from session where "userId" = $1', [userId]);
await pool.query('delete from account where "userId" = $1', [userId]);
await pool.query('delete from "user" where id = $1', [userId]);

const after = await auth.api.getSession({ headers: new Headers({ cookie }) });
check('the old cookie no longer resolves', after === null || after === undefined, String(after));

const again = await auth.api.signUpEmail({ body: { email, password, name: 'Synthetic again' }, asResponse: true });
check('the same email registers again', again.status === 200, `status ${again.status}`);

const rows = await pool.query('select count(*)::int as n from "user" where email = $1', [email]);
check('exactly one account holds that email', rows.rows[0].n === 1, `rows ${rows.rows[0].n}`);

const bad = await auth.api
  .signInEmail({ body: { email, password: 'wrong-password' }, asResponse: true })
  .catch(e => ({ status: e?.status ?? 0 }));
check('the new account still rejects a wrong password', bad.status === 401, `status ${bad.status}`);

await pool.end();
const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) process.exitCode = 1;

# Local auth tests (no cost, synthetic users only)

`local-better-auth-e2e.mjs` runs Better Auth itself, the engine behind Neon's
Managed Better Auth, against a disposable PostgreSQL database. It proves that a
session cookie stops resolving once the identity is deleted, that the same email
can register again, and that the new account still rejects a wrong password.

It is a proxy, not the hosted service. Neon adds a JWT and JWKS layer, email
delivery and an auth proxy in front of this engine; those parts are unverified
here and need an authorised, no-cost Neon environment.

Run it from a scratch directory that has the packages, so Node resolves them:

```
mkdir -p /tmp/ba && cd /tmp/ba && npm i --no-save better-auth pg
node /path/to/neon/tests/auth/local-better-auth-e2e.mjs
```

Environment: `PGHOST`, `PGPORT`, `PGUSER`, `PGDATABASE` (defaults point at a
local socket install), `BETTER_AUTH_SECRET`. The Better Auth tables are created
by `npx @better-auth/cli migrate -y --config <config>`.

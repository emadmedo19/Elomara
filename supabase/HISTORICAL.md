# Historical reference only — not deployed, not built

The app no longer talks to Supabase: `src/lib/neon.ts` is the only client and
`vite.config.ts` always builds for Neon.

This directory is kept deliberately, not because it runs:

- **Rollback evidence.** If a Neon problem forces a rollback, these migrations
  and edge functions describe the schema and jobs the Supabase project actually
  ran.
- **Data audit.** Anyone reconciling rows between the two databases needs the
  Supabase schema and its policies to compare against `neon/migrations`.

Do not treat these files as current: `neon/migrations` is ahead of them and is
the source of truth for the schema the app uses. Nothing here is executed by
CI, the Android build, or any workflow.

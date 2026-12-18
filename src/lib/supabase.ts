// Compatibility shim.
//
// Supabase is no longer a backend: `neonClient` is the only client. This module
// exists only because the browser fixtures in `tests/browser/build-*-fixture.mjs`
// replace the module at this exact path with a synthetic client. Removing the
// file breaks those fixtures, so it re-exports the Neon client until the
// fixtures are re-pointed at `lib/neon` (tracked as a follow-up).
export { neonClient as supabase } from './neon';

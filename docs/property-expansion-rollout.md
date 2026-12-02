# Residential property expansion — guarded rollout

Status: source implementation on `main`, **not a Play release**. No production data migration has been applied by this change.

## Scope implemented
- `building` (default for all existing buildings), `village`, `compound` as stored property kinds.
- `neon/migrations/036_property_kinds.sql`: additive column + type-safe creation and update functions; no customer records, accounts, payments, or subscriptions are reset.
- New-account guided setup and building-management form allow selecting property type and use appropriate unit labels.
- Collection overview shows villas/units for village/compound while ordinary building labels remain unchanged.
- Building subscriptions remain **one subscription per property**, not per unit. No change to prices, billing, trials or member entitlements.
- Dashboard financial aggregation groups receipts by apartment once, avoiding one full-ledger scan per apartment.
- No 75-unit hard limit was introduced; pricing segmentation is deferred until verified operating costs and compatibility are known.

## Migration and release order
1. Review this change and migration with existing live schema. Confirm whether later migrations modified the function definitions before applying it.
2. Back up the schema and apply migration 036 using the approved migration workflow. Keep existing customer records untouched.
3. Verify legacy existing buildings still read as `building`; manager can create a new village, add 365 units, edit fees, and read back `property_kind`.
4. Run `npx tsc --noEmit` and `npx tsx tests/large-property-financials.test.ts` in a normal development checkout.
5. Test Android UI with a synthetic 365-villa fixture, at least 4,380 receipts, sample expenses and maintenance events; verify reporting, PDF exports, search, startup, and resuming from background on a real midrange phone.
6. Compare Neon compute hours, data transfer, row counts and response times before/after under controlled usage. Optimize and re-test if needed; never test with customer data.
7. Publish through the explicit Google Play release workflow **only after** owner requests production publication. Do not publish OTA.

## Known limitations / not yet launched
- Existing screens beyond building setup, management and collection overview may still call units `شقق`; a complete terminology audit is required before advertising full village-native UX.
- For village/compound, the inherited `floor` column is retained for compatibility. Use 1 floor where not relevant; no separate villa numbering/zone model exists yet.
- Historical bulk migration is limited to 1,500 month-allocation records by the existing guided-setup RPC. This is separate from the 10,000-unit maximum and must be evaluated before importing a village's old transactions.
- Existing global loading of full receipts and expenses may generate substantial traffic over time. Financial calculation optimization alone does not solve database transfer; paginated or server-summary data fetching is future work.
- No tier pricing or 75-unit hard cap is enforced. Keep current subscribers' entitlements unchanged.
- The 365-villa synthetic accounting regression is only a unit-level simulation and does **not** verify live Neon throughput, report generation speed or device rendering.

## Verification log — December 2, 2026
- Reviewed main source and AGENTS.md; no new branches or Google Play/OTA releases were created.
- Added memoization of collection financial state and direct dashboard outstanding-unit aggregation to avoid repeated whole-ledger filtering in large properties.
- Added an idempotency guard for the additive property-kind check constraint.
- Independent Node.js in-memory grouping smoke check (not the application test suite): 75 units / 900 synthetic receipts 0.546 ms; 365 units / 4,380 receipts 3.056 ms; 1,000 units / 12,000 receipts 6.981 ms. Amount totals matched all expected values. These are single-machine grouping timings, **not** real app, Android, or Neon performance measurements.
- Verified code presence and cross-file integration through GitHub source inspection. The repository could not be cloned into the temporary test runtime because github.com DNS was unavailable. Consequently the full TypeScript check, browser/UI checks, and actual repository test file have **not** been executed in this session.
- No database migration was executed and no live customer records were used. The migration remains pending before any Play release.

## Follow-up compatibility review
- Confirmed by **read-only** Neon table inspection that production `public.buildings` has no `property_kind` column yet. Do not release property-aware app code without completing the reviewed migration.
- Compared the current Neon stored bodies of `create_manager_building` and `update_manager_building` with migration 036; after excluding new type-handling lines, the function bodies are unchanged. Migration 036 has **not** been applied to production.
- Collections list now renders 50 units per page when there are more than 50 results, with search/filter resetting page index. Old 14-unit buildings keep a single page.
- Full CI pass/fail could not be established via the available connector (commit statuses array empty). A zero-length status list is **not** proof of passing tests. CI was updated in the preceding commit to run the synthetic scenario.

## Isolated Neon migration rehearsal — December 2, 2026
- Ran migration 036's four SQL statements on a disposable Neon migration branch cloned from production, using the migration preparation workflow. All four succeeded.
- Confirmed the existing four building records on that branch retained `property_kind='building'`, both manager RPC functions contained the new property-kind handling, and the allowed-values constraint was present.
- Explicitly discarded rather than applying the rehearsal: `applied=false`; temporary branch `br-broad-haze-bepefy79` was deleted by the migration completion operation. No production schema update or customer-data modification occurred.
- This verifies migration execution and schema compatibility only. An authenticated end-to-end workflow, 365-unit creation and long-term query load have not been verified in a real Android app. Full CI results remain unconfirmed.

## 365-villa database creation check — December 2, 2026
- Ran migration 036 on another disposable Neon branch cloned from production, then created a *synthetic* village with exactly 365 apartment/unit records in that branch only.
- Verified `property_kind='village'`, `total_units=365`, `actual_units=365`, and monthly due `91,250.00 EGP` for 365 × 250 EGP; the cloned four original buildings retained `property_kind='building'`.
- A first SQL smoke script had an ambiguous test variable name and failed; corrected the **test script only** and reran successfully. No app error was inferred from the failed smoke script.
- Discarded the temporary branch using `complete_database_migration(..., apply_changes:false)`; the tool returned `applied:false` and confirmed branch deletion. Production remained unchanged.
- This establishes database persistence and basic sums, not Android rendering, Google Play availability, financial ledger receipts, PDF exports, authenticated admin flows, or Neon load performance. Production migration remains **not applied**.

## 365-unit browser and PDF regression coverage — December 2, 2026
- Extended the isolated collections fixture to allow `?count=365`, generating a mock village with 365 villas and 4,380 mock receipts. Its default `?count=14` remains the legacy building case.
- Added `tests/browser/test-village-collections.py` to cover mobile-width 365-villa paging (50 cards per page, 8 pages), next/previous, search for villa 365, and 14-flat fallback.
- Extended `tests/browser/test-statement-print.py` to `[14,80,365]`; the test verifies that every RES### row is present exactly once in PDF output, no printed page is empty, and print cancellation leaves the UI usable. The print fixture marks 365 as a village.
- Registered both browser tests in `.github/workflows/ci.yml`; the complete CI must still run before considering these cases passed. GitHub's available commit-status connector returned no status entries, which does **not** establish success or failure.
- This test coverage does not perform a live Android-device benchmark, nor does it use production Neon or publish a build.

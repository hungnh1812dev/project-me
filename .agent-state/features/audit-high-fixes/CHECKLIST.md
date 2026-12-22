# Checklist - CAHF
Base: 75a92aac · Updated: 2026-12-22 after CHECK feature tier=1 (all rows carried from phase CAHF, none re-run)
Test scope: 75a92aac..9abe81b5 · smoke: 8 specs (AdminAuth, ContentForm, CvPage, DocumentLifecycle, EdgeRouting, MediaUpload, SchemaBuilder, WebSession) · changed: none · focus: DocumentLifecycle, SchemaBuilder, ContentForm, AdminShell, Backups · selector after the user's 2026-12-22 answers (3 files marked tooling in apps/e2e/affected/answers.json): 0 of 112 specs, so the set is smoke + focus = 10 specs
Rows are in tasks/plan.md "Feature audit-high-fixes" (planner table); tier 1 results of qc:

| ID | Checker | Method | Status | Note |
|---|---|---|---|---|
| CAHF-1 | qc | T1 cli | pass | phase CAHF 2026-12-22: both audits exit 0 (remaining 14 / 4 moderate-low); ignoreGhsas untouched (diff adds only the mysql2 override) |
| CAHF-2 | qc | T1 cli | pass | phase CAHF 2026-12-22: lockfile and `pnpm why`: mysql2 3.27.0, systeminformation 5.33.37, vite 8.3.8 only |
| CAHF-3 | qc | T1 cli | pass | phase CAHF 2026-12-22: frozen install ok; `'mysql2@<3.24.7': 3.27.0` with comment (advisory, Prisma 7.10.1 pin, drop condition) |
| CAHF-4 | qc | T1 cli | pass | phase CAHF 2026-12-22: changes: mysql2 (+sql-escaper, -named-placeholders), systeminformation, vite (+rolldown 1.2.19, postcss 8.5.35, source-map-js 1.3.0, oxc types, emnapi/napi-rs) and dependents' peer suffixes |
| CAHF-5 | qc | T1 cli | pass | phase CAHF 2026-12-22: three manifests, only vite 8.3.4 to 8.3.8 |
| CAHF-6 | qc | T1 cli | pass | phase CAHF 2026-12-22: build, typecheck, lint, test --force (9 tasks), format:check, e2e test:unit all exit 0 |
| CAHF-7 | qc | T1 cli | pass | phase CAHF 2026-12-22: db:generate 0; cms-api unit 3823 tests and integration 1094 tests pass |
| CAHF-8 | qc | T1 cli | pass | phase CAHF 2026-12-22: form-commons build and shadcn --help exit 0 |
| CAHF-10 | qc | T1 cli | pass | phase CAHF 2026-12-22: module-index --check prints nothing |
| CAHF-14 | security-qc | T1 static | pass | phase CAHF 2026-12-22: diff 75a92aac..HEAD: only vite pins, mysql2 override (comment names GHSA), lockfile versions; no registry/tarball/git source change, ignoreGhsas untouched; prod audit exit 0 (4 moderate). Observation: lockfile adds a `deprecated` note on @smithy/core 3.36.2 (logger redaction bug), no version change |
| CAHF-9 | qc | T2 cli | pass | phase CAHF 2026-12-22: vite 8.3.8 ready for both; cms-admin http://localhost:5173/ 200 (its main.tsx 200); ab-slider playground http://localhost:5175/playground/ 200 (root path 404 by design: the page is playground/index.html); both processes stopped, ports free |
| CAHF-11 | qc | T3 cli | pass | phase CAHF 2026-12-22: gate set 10 specs on the kept stack HEAD 9abe81b5: 108 tests passed (8.3m); selector 0 of 112 after the user's tooling answers; the earlier stray 25-spec run did not affect it |
| CAHF-12 | qc | T3 cli | pass | phase CAHF 2026-12-22: kept stack HEAD 9abe81b5: images built, 6 services healthy, cms-api-init Exited (0): 39 migrations applied, "All migrations have been successfully applied", roles seeded; no error lines; image holds only mysql2 3.27.0 |
| CAHF-13 | qc | T3 cli | pass | phase CAHF 2026-12-22: admin root 200, script /assets/index-Bp-CfxXk.js plus runtime, vendor, vendor-react JS and index CSS all 200 with right content types; /login and /accounts 200; CSP header (nonce style-src, script-src self + Turnstile) comes from nginx config untouched in the diff; the only script tag is the external module, no inline script |

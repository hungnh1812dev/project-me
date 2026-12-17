# Backups list
Done: 2026-12-17 · Commits: 21f6fb5c..3b8bba04 · Apps / packages: cms-admin, e2e, docs

## Overview
The `/backups` page loads the backups list when it opens, with no check button, and shows the list 10 per page with the shared pagination. Owners and holders of `backups: read` see the same list; other accounts see the forbidden note and send no request.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Load on open | One `GET /backups` on open, loading then table, Refresh loads again; check card and button removed | BL-1 (ade55a6d) |
| Ten per page | 10 rows per page with "1–10 of n", summary counts the whole list, refresh keeps or clamps the page | BL-2 (9a1f9f49) |
| e2e specs | Backups specs run without the check button; gate set green on the full stack | BL-3 (d1d2cfff, b87be2e2, d8e2789a) |

## Structure
Commits `21f6fb5c..3b8bba04` also hold 17 commits of other branch work (e2e coverage map, rate-limit reset route, checklist settings); their files are listed under the same groups below.
- apps/cms-admin/src: `features/backups/` (Backups.queries.ts), `views/backups/` (BackupsPage.tsx, tests), `configs/locales/en/` (Backups.ts, copy.snapshot.json); `views/schema-builder/` (SchemaJson.rules.test.ts, other branch work)
- apps/cms-api: test-only rate-limit reset route and its guards/config (other branch work)
- apps/e2e: `tests/` Backups.e2e.spec.ts, BackupsCard.e2e.spec.ts, BackupsProduction.e2e.spec.ts, AdminCardScreens.e2e.spec.ts; `affected/`, `src/`, coverage and selection scripts (other branch work)
- docs/modules: cms-admin/backups.md, cms-admin/views-backups.md; plus docs for e2e and cms-api (other branch work)
- scripts/, CHANGELOG.md, .claude, .gitignore, .husky, AGENTS-SETUP.md (other branch work)

## Major issues
None

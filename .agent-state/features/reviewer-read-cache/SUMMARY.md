# reviewer-read-cache
Done: 2026-12-18 · Commits: 52517980..c33e92d9 · Apps / packages: apps/cms-admin, apps/e2e

## Overview
Reviewer sessions in the admin app keep their reads for 5 minutes, so reopening a screen within that time sends no new request. The sign-in page keeps the reviewer entry status for the same length; a closed or off entry hides the button at once.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Reviewer read cache | Reviewer session reads kept for 5 min (`REVIEWER_READ_CACHE_MS`); other session kinds and session end use the defaults | RC-1 |
| Entry status cache | Sign-in page keeps the entry status for 5 min; a refused entry hides the button | RC-2 |
| e2e coverage | Spec for the read cache; spec-source entry added by hand (full coverage rebuild dropped by user) | RC-3, DR1 |

## Structure
apps/cms-admin
- src/features/auth: ReviewerReadCache.rules.ts (new), ReviewerReadCache.rules.test.ts (new), AuthWiring.setup.ts
- src/features/reviewer: Reviewer.queries.ts, Reviewer.errors.ts (+ tests)
- src/views/login: ReviewerEntryDialog.tsx (+ test)
- src/app, src/configs, src/libs, src: AppServices.setup.ts, Auth.constants.ts, QueryClient.setup.ts, FeatureTiers.architecture.test.ts
apps/e2e
- tests: ReviewerReadCache.e2e.spec.ts (new)
- src: Coverage.fixture.ts
- affected: spec-source-files.json, spec-declared-files.json, spec-flows.json
docs/modules/cms-admin: auth.md, reviewer.md

## Major issues
None

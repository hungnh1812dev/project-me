# Summary - remove-cv-type-a

Type: Break (branch `break/remove-cv-type-a`, from develop). Base: ce90b631. Head: 09ec86f0. Commits: 23.

## Overview
Removes the page-cv-a content type (the CV-A page). CV-B (page-cv-b) replaces it everywhere it was used. Phase 1 removed the CV-A page from the web app and the seeds; phase 2 moved the admin and e2e tests to page-cv-b and dropped page-cv-a in cms-api with a destructive migration.

## Sub-features
- Phase 1, the web serves no CV-A: the CV-A page, its BFF route and look removed; /cv/<id> is not found; CV-A e2e specs moved to CV-B; seeds without page-cv-a.
- Phase 2, the admin tests on page-cv-b and cms-api drops page-cv-a: cms-admin unit tests read the frozen fixture; e2e document, list, form, component, access and schema builder specs on page-cv-b; cms-api drops the schema, adds migration 0042 and moves the owner-only list to page-cv-b and cv-profile; the smoke stack's stack probe and seed no longer name page-cv-a.
- Direct requests: a schema builder layout fix at 375 px (DR1); a cms-api integration case for a role naming a sensitive component (DR2); the smoke stack serves the test-only rate-limit reset (DR3).

## Structure
- apps/cms-api: content schema, migration 0042, access rules, integration tests.
- apps/cms-admin: schema builder canvas, unit tests.
- apps/web: CV-A page removed; CV-B view kept.
- apps/e2e: specs moved to page-cv-b; coverage map answers.
- scripts/stack, scripts/lib, scripts/smoke: seeds, stack probe, smoke stack config (NODE_ENV=staging, loopback proxy port).
- docs: cms-api patch note (migration 0042), module docs for access control, content schema, cms-api README, local-run guide.

## Commits
- Phase 1: e16264df, 74ce8314, 8e990838, fa1142ca, 864d70a9
- Phase 2: 12ee3cf4, c80ef1a9, a9523896, a26b04ff, 2e7aff67, 80c1f419
- Direct requests and fixes: f3d036a9 (DR1), 1b9484ca, 8d849d3c, f0c0d062 (DR2), 6cbbc96f and 3632831d (DR3), 869baf34 and 8366fe9e and b7f99c12 and d6b5eb90 (checkpoint fixes), 7d521eba and 09ec86f0 (feature fixes)

## Resolved issues
None (major issues). Per-round findings were closed in their checklist runs.

## Open
- Migration 0042 is applied on the dev database (by the dev stack start). It has not been run on any other database; running it there needs the user's yes.
- The e2e coverage map (`apps/e2e/affected/`) was not refreshed at the checkpoint; `spec-source.mjs` still crashes on specs missing from the tests folder (tool defect, not fixed here).
- The owner-only list does not include page-cv-a any more; any caller of page-cv-a (REST, GraphQL, API tokens) must use page-cv-b.

# Summary - test-fixes

Type: Chore · Base: abbb010a · Head: 75a92aac · Branch: none

## Overview
Made the local full test run green on `develop` by fixing timing-dependent and over-strict tests in three apps and the e2e env contract. No product behaviour changed; the cms-api race test now accepts the stale-version 409 that the product already returns.

## Sub-features
- Phase 1, Local test runs green: TF-1 (collection list debounce test on fake timers), TF-2 (optional editor env keys via `optionalEnv`), TF-3 (spec setup contract accepts a shared `declareSpecSetup` import), plus three test fixes found by the local run (ab-slider timeline stepping, cms-admin redirect waits, cms-api delete-race outcome set).

## Structure
- `apps/cms-admin/src/views/collection-list/` - 2 test files
- `apps/cms-api/test/integration/` - 1 integration spec
- `apps/e2e/src/` and `apps/e2e/.env.example` - env contract and specs
- `packages/ab-slider/src/engine/` - 1 test file

## Commits
- 1c82d3ee · test(cms-admin): drive the collection list filter debounce test with fake timers
- be11799c · test(e2e): read optional editor env keys through optionalEnv
- c621330f · test(e2e): accept a shared import of declareSpecSetup in the setup contract
- 70360e34 · test(ab-slider): step the gsap timeline by hand in animated slider tests
- 9d0eb2b3 · test(cms-admin): wait for the loaded single page in the redirect tests
- 75a92aac · test(cms-api): accept a version conflict when a delete races a single save

## Checks
- Checkpoint CTF passed 2026-12-22 (qc and security pass; CTF-10 waived by the user, who runs the full e2e suite by hand).
- Feature checks: qc pass (tiers 1 and 2); security n/a (one phase).

## Major issues
None.

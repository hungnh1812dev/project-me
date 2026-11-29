# CV-B
Done: 2026-11-29 · Commits: 877250948d69..273a3f90 · Apps / packages: cms-api, cms-admin, web, e2e, scripts, docs

## Overview
Adds the CV-B page type: an owner-only CV (`page-cv-b`, linkOnly, draft and publish) with its seed data, the owner-only access rule shared with CV-A, the CV-B web page with print view, and an owner-role exception in the BFF privileged-account check. Phase 4 (reopened 2026-11-29) made the e2e suite follow the owner-only rule.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| CV-B content type and seed | `page-cv-b` schema, `cv-common-text` gains `featuredProject`, seeded owner CV | Phase 1 (CVB-A) |
| Owner-only access | Only the owner sees a CV-A/CV-B; wildcard grants never cover owner-only types; owner role passes the privileged-account refusal | Phase 2 (CVB-B) |
| CV-B page | Web CV-B view, owner render, print, BFF path with no-index headers | Phase 3 (CVB-C) |
| e2e follows the owner-only rule | Specs act through roles naming `page-cv-a`, read-only and owner cases, invited-account cleanup | Phase 4 (CVB-18..22) |

## Structure
- `apps/cms-api`: `content/schemas` (`page-cv-b.json`, `cv-common-text.json`), `content/migrations`, `src/modules/access` (domain), `src/modules/identity` (application, cli), `test/architecture`, `test/fixtures`, `test/integration`
- `apps/cms-admin`: `src/views/api-tokens`
- `apps/web`: `src/app/cv`, `src/app/cv/b/[documentId]`, `src/app/api/v1/cv/b/[documentId]`, `src/features/cv`, `src/features/session`, `src/features/not-found`, `src/views/cv`, `src/views/cv-b` (new), `src/apis/server/graphql` (mocks), `src/configs`
- `apps/e2e`: `src` (new helpers), `tests` (CV-B, link-only, content, presence and password specs)
- `scripts`: `lib`, `smoke`
- `docs`: `adr` (0018 owner exception), `flows/public-site`, `global/reference`, `guidelines`, `modules` (web, e2e)
- root: `CHANGELOG.md`, `package.json` (`e2e:affected` script)

## Major issues
None

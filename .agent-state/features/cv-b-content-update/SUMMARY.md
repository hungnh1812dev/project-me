# cv-b-content-update
Done: 2026-12-05 · Commits: 6b14bb49..3a54c490 · Apps / packages: cms-api, web, cms-admin, e2e

## Overview
The open CV-B changes are committed and covered. The CV-B page shows a position under the name, skills grouped by enumerated group names with years of experience, a new section order, and a photo on and dark header at start. Stored CV-B data and CV labels are lost on deploy by design (owner re-enters position and skills; release note).

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| page-cv-b content and migrations | `position` and grouped skills; headline, avatar flag and old skill rows dropped (0027-0031) | CBU-1 |
| CV-B label record and tests | Web tests match the one-field label record; route test mocks the renamed view | CBU-2 |
| CV-B contract and page | GraphQL contract, mock, title `name - position`, grouped skills, dot rule, toolbar keys | CBU-3, CBU-4 |
| Web import guards | Restored; view part folders may import their own view | CBU-5 |
| Media delete confirm | Confirm button reads `Delete` | CBU-6 |
| e2e follow-up | CV-B and media e2e specs follow the new data | CBU-A |

## Structure
- cms-api: `content/` (migrations 0027-0031, `schemas/page-cv-b`, `schemas/header`), `test/integration`
- web: `src/features/cv`, `src/views/cv`, `src/views/cv-type-b`, `src/apis/server/graphql` (mocks), `src/app/cv/b`, `eslint.config.mjs`
- cms-admin: `src/configs/locales/en`, `src/views/media-library`
- e2e: `src/CvPrint.fixture.ts`, `tests/` (CvB and media specs)
- docs: `docs/modules` (web, content schema), `CHANGELOG.md`

## Major issues
None

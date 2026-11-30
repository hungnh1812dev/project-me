# CV-B redesign
Done: 2026-11-30 · Commits: 2af33b8e..c880e711 · Apps / packages: apps/cms-api, apps/web, apps/e2e, docs

## Overview
The owner's `/cv/b/<id>` page shows a white CV-B sheet of 900 px in the ADR 0029 look: owner toolbar (Photo, Dark header, Black and white, Print), light or dark header, section bands, featured project, grouped skills, work experience timeline, project cards with a live link, and a colour print on A4. Labels come from the CMS.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| CMS labels and project link | Five CV-B labels on cv-common-text and a role project liveLink on page-cv-b (migration 0023) | CVR-1, CVR-2 |
| Sheet, tokens and toolbar | CV-B colour, shadow and width tokens, self-hosted faces, owner toolbar, white sheet, header | CVR-3, CVR-4 |
| Sections and timeline | Section bands, featured project, skill groups, education, languages, work timeline, project cards, print fixes | CVR-5, CVR-6 |

## Structure
- apps/cms-api: content/migrations/0023_cv_b_labels_and_project_link.sql, content/migrations/snapshot.json, content/schema.graphql, content/schemas/cv-common-text, content/schemas/page-cv-b, test/integration/ContentMigrations.integration.spec.ts
- apps/web/src: app/layout.tsx and its test, assets/styles/app.css, apis/server/graphql/mocks (PageCv.mock.ts, PageCvB.mock.ts)
- apps/web/src/features/cv: Cv.graphql.ts, CvSheet.tsx, index.ts and their tests
- apps/web/src/views/cv-b: CvBHeader, CvBIcon, CvBSection, CvBToolbar, FeaturedProjectSection, PageCvB (client, graphql, page), WorkExperienceSection, each with its test
- apps/e2e: src/CvPrint.fixture.ts, tests/CvB.e2e.spec.ts
- docs: modules/MODULES.md, modules/content-schema.md, modules/web/cv-b.md, modules/web/cv.md

## Major issues
None.

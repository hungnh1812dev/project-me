# content-type-rename
Done: 2026-12-09 · Commits: c360e37b..15dffa4a · Apps / packages: cms-api, web, cms-admin, e2e, scripts

## Overview
The CMS content types are renamed to their new names end to end: the database migration carries existing rows into the new tables, the CV, footer, not-found and status pages read the renamed types, footer, not-found and consent text render as sanitized richtext, and the smoke and dev seeds, e2e constants and specs use the new names.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Schema and data | Migration 0034 keeps the rows of the renamed types, ids and sequences included | CTR-1 |
| CV access | cv-profile stays owner-only; cms-api tests read the new types | CTR-2 |
| CV pages | CV pages read cvProfile | CTR-3 |
| Site footer | Footer reads the footer type | CTR-4 |
| Not-found and status | Not-found page and status part read the page types | CTR-5 |
| Sanitized richtext | Footer, not-found and consent text render as sanitized richtext via one shared component | CTR-6 |
| Seeds | Smoke and dev seeds publish the renamed types | CTR-7 |
| e2e | Constants and specs use the renamed types | CTR-8 |

## Structure
- apps/cms-api: content/migrations, content/schemas (cv-profile, footer, module-footer, module-consent, page-status, page-not-found), src/modules/access/domain, test/integration, test/fixtures
- apps/web: src/views/cv, src/views/cv-type-b (toolbar, header), src/features (cv, site-footer, not-found, status, consent), src/components (layouts), src/apis/server/graphql/mocks, src/app, src/libs
- apps/cms-admin: src/views/schema-builder
- apps/e2e: src, tests
- scripts: smoke, lib
- docs/modules: web, e2e, index

## Major issues
None

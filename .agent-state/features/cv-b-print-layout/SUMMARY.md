# Summary - cv-b-print-layout

Type: Feature · Size: medium · Base: 50465e376ff7b79b9bc2b60dd1500e684da3b11d · Head: 3f6535ac

## Goal
The CV type B page prints as a clean, ATS-friendly page: a real print table that repeats its top and bottom gap on every page, Inter for print, tighter print spacing, and skill groups that accept any name.

## Outputs
- CV-B print layout: a print table with repeating header and footer gaps, print font, spacing, skill rows and project title lines (apps/web, views/cv-type-b).
- Print font loads once with the site fonts (libs/SiteFonts.ts); the separate print font file is removed.
- Print margins: CV-A and CV-B page spacing tokens changed (8mm side, 10mm top and bottom), pinned by tests.
- Content type: the skill group name is free text, with migrations 0035-0037 (metadata only).
- Fix round: primary button focus ring restored; skill years read "(4 years)".

## Overview
- Phase 1 (CV-B print layout committed and covered): CBPL-1 to CBPL-3, then the CBPL-A checkpoint with one fix round.

## Structure
- apps/cms-api: content schema page-cv-b, migrations 0035-0037 and snapshot.
- apps/web: cv-type-b views and tests, cv-type-b Section, layout test, app.css, SiteFonts.ts, PageCv mock and test.
- packages/form-commons: tokens.css (primary shadow tokens), Button test.
- apps/e2e: CV-B and CV-A print specs and fixtures, PDF tools client.
- docs: public-site SPEC (PS-9), content-schema, web cv-type-b and site-theme module docs, CHANGELOG.

## Commits
- 47d05e89 feat(web,cms-api): cv type B print layout with content migrations 0035-0037
- 29470e4c fix(web): mark the cv type b print table as layout only
- 07d52390 refactor(web): load the cv type b print font with the site fonts
- 0a1125ba test(web): pin the cv type A print margins
- 0c70a6f8 docs(web): document the cv type b skill group name as free text
- 9a2b3579 fix(web,form-commons): show the primary button focus ring and space the cv b skill years
- 3f6535ac test(e2e): cover the cv b print layout and cv a print margins

## Open risks
- Primary button focus ring is about 2.7:1 against the light page; kept on the shared token by user decision.
- Visual DevTools review of the CV-B and CV-A pages was not run (see features.md Follow-ups).

## Resolved issues
None (major issues).

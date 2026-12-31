# Summary: page-metadata-json

Base: c6368f44 · Head: 4d002a72 · Type: Break · Branch: break/page-metadata-json

## Overview

Page metadata is now one Next.js-shaped JSON value per page (`metadata`), with `hideSearchEngine` as a separate switch. The value is validated by a whitelist in cms-api, edited as JSON in cms-admin, and spread over each public page's defaults in web, which also sets robots and the sitemap entry from `hideSearchEngine`. The end-to-end suite proves the shape on all six types.

## Sub-features and phases

- Phase 1, cms-api: the `metadata` value in the Next.js shape, the stored values migrated, `hideSearchEngine` added.
- Phase 2, cms-admin: the `metadata` field as a JSON editor, `hideSearchEngine` as a switch.
- Phase 3, web and cms-api: GraphQL serves `metadata` as JSON; every public page and the sitemap read `metadata` and `hideSearchEngine`.
- Phase 4, e2e: `PageMetadata.e2e.spec.ts` checks the shape on the six types, the head tags, the sitemap, the refusal cases and production-mode robots; the test map is refreshed.

## Structure

- apps/cms-api: content-engine field types and constants, contract, GraphQL schema, content schemas (`page-*`, `header`), migration 0043, integration test.
- apps/cms-admin: content fields (metadata JSON editor, switch), locales.
- apps/web: `features/page-metadata`, `features/site-header`, `features/status`, config security and contract, views (home, status, about-me, projects, project, project-personal), sitemap.
- apps/e2e: `tests/PageMetadata.e2e.spec.ts`, affected test map.
- docs: `docs/apps/web`, `docs/flows` (about-me, content-editing, content-modeling, public-site), `docs/global/reference`, `docs/modules`.

## Commits

- 0b5cc1e1 docs(content): page metadata is one Next.js shaped JSON value with hideSearchEngine apart
- 2f57aa75 feat(cms-api)!: accept page metadata as a Next.js shaped whitelist
- 7a66adbd feat(cms-api): migrate page metadata to the Next.js shape and add hideSearchEngine
- 0d20e313 chore(e2e): map the page metadata migration as ignore in the affected answers
- 86cae952 chore(web): drop stale structure debt entry for PageCv.data.ts
- 93059ee2 feat(cms-admin): edit page metadata as one JSON value checked like the API
- f88d67e9 feat(cms-api)!: serve page metadata as one JSON value in GraphQL
- 66930cec docs(web): page metadata layers name header.appName, and an over-cap list is dropped whole
- 94ddc019 feat(web): spread the page metadata shape over the site defaults
- dc462cc3 feat(web): read page metadata and hideSearchEngine on every public page and the sitemap
- bf9f14a8 test(e2e): page metadata is checked in the Next.js shape with hideSearchEngine
- 247db280 fix(web): always set the share image so the file picture is not linked
- f541ce52 test(e2e): page metadata sitemap check follows hideSearchEngine
- 4d002a72 test(e2e): page metadata flows are checked in the Next.js shape and the test map is refreshed

## Issues

None (major issues). Minor items: the JSON editor's invalid-input message gives an array example for an object field (noted, not changed); the spec-coverage and cache-bound specs noted during the checks were resolved as recorded in the board.

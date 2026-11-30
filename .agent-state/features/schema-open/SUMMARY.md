# Schema open
Done: 2026-11-30 · Commits: 9203b73e..e01d06db · Apps / packages: cms-api, cms-admin, e2e

## Overview
With the schema-file switch on, the owner opens a content type from the schema folder in the schema builder, edits it with its slug read only and saves it over its own file. A type saved this way stays in update mode. Two owner read routes list and read the schema files. With the switch off, the page is as before.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Schema file routes | Owner list and read of the schema folder's `schema.json` files, gated by the switch, own throttle | SBO-1, SBO-2 |
| Schema file calls | cms-admin calls and hooks for the file list and reads, with the read-error copy | SBO-3 |
| Update mode | After the first save the slug is read only and the next save is an update | SBO-4 |
| Open schema action | "Open schema" lists the folder and loads a chosen file in update mode | SBO-5 |
| Fixes and direct requests | Slug length cap, read-error copy, test gaps, e2e lint | SBO-A/B fixes, DR1, FX2, FX3 |

## Structure
- apps/cms-api/src/modules/content-engine/ (folder reads, adapters, domain, application)
- apps/cms-api/src/modules/content-types/ (owner routes, application, domain, http)
- apps/cms-api/test/ (integration, architecture)
- apps/cms-admin/src/views/schema-builder/ (open action, update mode)
- apps/cms-admin/src/features/content-types/ (schema file calls and hooks)
- apps/cms-admin/src/configs/ (locales/en copy)
- apps/e2e/src/ and apps/e2e/tests/ (open, change, save and reopen cover; lint fixes)
- docs/flows/schema-builder/, docs/global/reference/, docs/modules/cms-api/, docs/modules/cms-admin/
- CHANGELOG.md

## Major issues
None

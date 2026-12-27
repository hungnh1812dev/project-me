# schema-manage
Done: 2026-12-27 · Commits: 99dd0eb7..cc187baa · Apps / packages: apps/cms-api, apps/cms-admin, apps/e2e, scripts

## Overview
The owner deletes a content type from the schema builder, dropping its tables or keeping them in the database. A SQL migration file is written only when the database changes; other changes update `snapshot.json` alone. Adding or deleting a type needs no test change.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| SQL-only migrations | `hasSqlStatements` decides the file; `content:migrate` syncs the rest from the snapshot (CM-17) | SM-1 (376e128f) |
| Delete a type | `POST /content-types/schema-save/delete` and the "Delete content type" panel (SB-23, SB-24) | SM-2 (376e128f), SM-3 (649f9820), SM-4 (2b22a8b1) |
| Tests free of the type list | Frozen content folder in cms-api, types read from the stack in e2e, skip when a sample type is gone | SM-5, SM-6 (f49bb7b0), e2e map (cc187baa) |

## Structure
- apps/cms-api/src/modules/content-engine/, content-types/; test/fixtures/content/ (frozen copy), test/integration/RepositoryContent.integration.spec.ts
- apps/cms-admin/src/views/schema-builder/panels/ (DeleteTypePanel, StartCard, WrittenFiles), dialogs/, src/features/content-types/, src/config/locales/en/SchemaDelete.ts
- apps/e2e/src/ (ContentFolder.fixture.ts, ContentTypes.fixture.ts), tests/SchemaCreateDelete.e2e.spec.ts; scripts/smoke/SeedContent.mjs

## Major issues
| Issue | Problem | Impact | Root cause | Fix |
|---|---|---|---|---|
| e2e lost saved schemas | Schema e2e specs reset `snapshot.json` to the last commit | A type saved but not committed lost its snapshot entry; existed before | The undo ran `git checkout` | The undo restores the bytes read before the test (f49bb7b0) |

Known limit: 10 of the 12 types feed apps/web; deleting one breaks its page, and the specs of that page fail.

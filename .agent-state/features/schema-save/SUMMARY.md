# schema-save
Done: 2026-11-30 · Commits: bb3be0cc..26bd9535 · Apps / packages: apps/cms-api, apps/cms-admin, apps/e2e, packages/form-commons, scripts/smoke, docs

## Overview
The owner can save a content type built on the schema builder into the cms-api content folder. The save writes the schema file, the next migration with its snapshot and the SDL, all or nothing. It is owner-only, behind `SCHEMA_SAVE_ENABLED`, and refused in production.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Folder per content type | each type lives in `content/schemas/<slug>/schema.json`; the loader rejects stray or mismatched files | SSV-1, SSV-2 |
| Save switch | `SCHEMA_SAVE_ENABLED` and its production guard | SSV-3 |
| Reserved slug | `schema-save` cannot be used as a content type slug | SSV-4 |
| Save a definition | all-or-nothing write of schema file, migration, snapshot and SDL; refuses pending, existing or missing files, destructive changes and symbolic links | SSV-5 |
| One SDL renderer | one renderer for `graphql:print-schema` and the save; print-schema output unchanged | SSV-6 |
| Save routes | owner-only GET and POST `/content-types/schema-save`, one save at a time per process | SSV-7 |
| Admin calls | cms-admin save status and save calls | SSV-8 |
| Save on the builder | "Save to schema folder" with confirmation, written files, next steps and refusal messages | SSV-9 |

## Structure
```
apps/cms-api/
  .env.example, README.md
  content/schemas/<slug>/schema.json   (9 types)
  src/common/errors, src/common/http, src/config
  src/modules/content-engine/          (adapters, application, cli, domain)
  src/modules/content-types/           (module, application/SchemaSave, domain/SchemaSave.rules, http)
  src/modules/graphql/                 (cli/PrintSchema, http/schema/SchemaBuilder.rules)
  test/architecture, test/integration  (SchemaSave, ContentMigrations, RouteSnapshot)
apps/cms-admin/
  src/configs                          (Api.endpoints, locales/en SchemaBuilder, copy.snapshot.json)
  src/features/content-types           (SchemaSave.queries, ContentTypes.api, index, tests)
  src/views/schema-builder             (ExportPanel, SaveSchemaDialog, SchemaBuilderPage, SchemaJson.rules.test)
  test/CvPage.fixture.ts
apps/e2e/tests/                        (SchemaBuilder, SchemaBuilderValidateApi, ComponentItemTitleFlow)
packages/form-commons/src/components/forms/form-alert/FormAlert.tsx
scripts/smoke/SeedContent.mjs
docs/adr/0006-cms-api-clean-architecture-layers.md
docs/deployments/kubernetes.md
docs/modules/MODULES.md, docs/modules/content-schema.md, docs/modules/graphql.md
docs/modules/cms-admin/{content-types,schema-builder}.md
docs/modules/cms-api/{config,content-engine,content-types}.md
CHANGELOG.md
```

## Major issues
| Issue | Problem | Impact | Root cause | Fix |
|---|---|---|---|---|
| SSV-B-qc-3 | `RouteSnapshot.integration.spec.ts` did not list GET and POST `/api/v1/content-types/schema-save`; 1 of 814 integration tests failed | cms-api integration suite was red | routes were added without updating the expected route list | both pairs added to `EXPECTED_ROUTES` in registration order |

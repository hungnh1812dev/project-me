# schema-save-destructive
Done: 2026-12-01 · Commits: 53ea683d..d218afff · Apps / packages: apps/cms-api, apps/cms-admin, apps/e2e, docs, CHANGELOG.md

## Overview
A save that deletes data is refused until the owner confirms it. The owner chooses "Delete now" (the migration drops the columns or tables) or "Delete from schema only" (they leave the schema, the API and the admin, and stay in the database with their data). The save route accepts the confirmation, and the builder shows a "This save deletes data" dialog listing each change.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Change kinds and kept targets | Every destructive change carries a kind; kept columns and tables are recorded in the snapshot and carried across renames | SBD-1 |
| Owner confirmation on save | The save writes apply or schema-only only when the confirmation names exactly the planned targets | SBD-2, SBD-3 |
| Destructive save types in cms-admin | The save request, change list and failure are typed; the export panel lists each change | SBD-4 |
| "This save deletes data" dialog | The refused save opens the dialog; the owner's choice is re-sent with the confirmation | SBD-5, SBD-6 (e2e) |

## Structure
```
apps/
  cms-api/src/modules/
    content-engine/   adapters/MigrationFiles, application/ContentTypeFiles.service,
                      domain/ContentEngine.constants, KeptTargets.rules (new),
                      domain/SqlGenerator.rules, domain/DataStep.rules, index
    content-types/    application/SchemaSave.service, domain/SchemaSave.rules (new),
                      http/ContentTypes.controller
  cms-api/test/integration/SchemaSave.integration.spec.ts (new)
  cms-admin/src/
    features/content-types/   ContentTypes.api, ContentTypes.constants, index,
                              SchemaSave.queries.test (new)
    views/schema-builder/     DestructiveSaveDialog (new), ExportPanel
    configs/locales/en/       SchemaBuilder, copy.snapshot.json
  e2e/tests/SchemaDestructiveSave.e2e.spec.ts (new), CvB.e2e.spec.ts
scripts/dev-stack.sh
docs/ (modules, api-contract), CHANGELOG.md
```

## Major issues
None

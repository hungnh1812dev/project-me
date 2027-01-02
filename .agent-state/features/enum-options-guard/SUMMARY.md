# enum-options-guard
Done: 2027-01-02 · Type: Feature · Branch: feature/enum-options-guard (local, not pushed) · Base: 8f75fd2f · Apps / packages: apps/cms-api

## Overview
Closes the "Enumeration narrowing guard" row of the doc review (content-modeling CM-19). A generated migration that takes an option from an `enumeration` field, or turns a field into one, now checks the stored values and stops `content:migrate` when one does not fit. The error names the column, the number of rows and up to 10 documents, never a value. `content:generate` and the schema builder save share it.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Plan and render | Finds the columns to check and writes one block at the end of the file; options stand in it as hex | EG-1 |
| Proof and docs | Postgres tests of every case, schema save test, docs | EG-2 |

## Structure
- apps/cms-api/src: `modules/content-engine/domain/migration/ValueChecks.rules.ts`, called by `SqlGenerator.rules.ts` and `MigrationRender.rules.ts`; message in `cli/ContentGenerate.command.ts`
- apps/cms-api/test: `integration/ContentMigrations.enumoptions.integration.spec.ts`, a case in `SchemaSave.integration.spec.ts`
- docs: `content-schema.md`, `cms-api/content-engine.md`, ADR 0026 (amended)

## Major issues
None.

# Checklist - feature enum-options-guard
Base: 8f75fd2f · Updated: 2027-01-02 after CHECKLIST
Test scope: 8f75fd2f..HEAD · cms-api suite and the schema builder e2e specs

| ID | Description | Input | Expected output | Checker | Method | Source | Status | Note |
|---|---|---|---|---|---|---|---|---|
| CEG-A1 | CM-19 acceptance 1 to 9 | ValueChecks unit spec, enumoptions and SchemaSave integration specs | each has a passing test | qc | T1 cli | planner | pass | criterion 9 also by CEG-A3 |
| CEG-A2 | cms-api suite, typecheck, lint, structure, format | `turbo run test --filter=@abyss/cms-api`, root checks | exit 0 | qc | T1 cli | planner | pass | 4502 passed |
| CEG-A3 | No committed migration, snapshot or GraphQL schema changes | `content:generate --check`, `graphql:print-schema --check` | no change | qc | T1 cli | planner | pass | |
| CEG-A4 | Option text cannot leave its literal or the block; no stored value in the error; identifiers only from planTables | diff review; hostile options on Postgres | no finding | security-qc | T1 static | planner | pass | options are hex, comment line is JSON; done by the building session, no separate reviewer |
| CEG-A5 | A deploy stops on a stored removed option and passes after the correction | full stack, en-vocab without C2, one published document with C2 | exit 1 naming the document, API still serves, then exit 0 | qc | T3 cli | planner | pass | draft and published row counted (2 rows, 1 document) |
| CEG-A6 | Schema builder e2e specs | SchemaDestructiveSave, SchemaBuilder, SchemaOpenReopen, SchemaCreateDelete | pass | qc | T3 e2e | planner | pass | 37 passed, 7 skipped: schema save is off on the production-like stack; the save is covered by SchemaSave.integration |
| CEG-A7 | Docs, CHANGELOG, module index, feature close | `module-index --check`, `feature-close --check` | no output | qc | T1 cli | planner | pass | |

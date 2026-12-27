# Checklist - schema-manage
Base: df1c25f7 · Updated: 2026-12-27 at close
Run in the main session without qc or security-qc agents (checker `session`).

| ID | Description | Input | Expected output | Checker | Method | Source | Status | Note |
|---|---|---|---|---|---|---|---|---|
| CSM-1 | Type-check, lint, structure check, module index | `pnpm typecheck`; `pnpm lint`; `pnpm structure:check`; `.claude/bin/module-index --check` | No errors; the last prints nothing | session | T1 cli | planner | pass | clean |
| CSM-2 | Unit and integration tests | cms-api and cms-admin suites | All pass | session | T1 cli | planner | pass | unit 2739; integration 1103 and cms-admin 1415 last run in the scratch copy of CSM-6 |
| CSM-3 | Generated files are current | `content:generate --check`; `graphql:print-schema --check` | Nothing to write | session | T1 cli | planner | pass | |
| CSM-4 | Delete route security | Read of the route, service and folder code; integration tests | Owner only, off by the switch, known slug only, no recursive delete, all or nothing | session | T1 cli | planner | pass | no separate security agent |
| CSM-5 | Create, rename and delete a type | Dev stack, throwaway type | SQL file on create and delete only; folder restored | session | T2 e2e | planner | pass | SchemaCreateDelete |
| CSM-6 | Types change, tests do not | Scratch copy without `en-vocab`, with a new type | Suites pass with no test edited | session | T1 cli, T2 e2e | planner | pass | the env example contract tests failed only because the copy left out `.env.example`; 7 e2e specs: 47 passed, 13 skipped, against a dev stack that still had `en-vocab` |
| CSM-7 | cms-admin e2e | `--grep @cms-admin` on the dev stack | All pass | session | T2 e2e | planner | pass | 509 passed |
| CSM-8 | Production-like stack | `pnpm smoke` | All pass | session | T3 | session | n/a | not run in this feature |

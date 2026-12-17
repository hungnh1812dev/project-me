# Audit logs
Done: 2026-12-17 · Commits: 9ddf1937..5e7867e7 (59 commits) · Apps / packages: cms-api, cms-admin, e2e (scripts, docs)

## Overview
Only the owner reads, filters and cleans the audit log: through `GET /audit-logs` and `POST /audit-logs/purge` in cms-api, and the `/audit-logs` page in cms-admin. Reviewer activity is recorded per request and per idle end; rows past `AUDIT_LOG_RETENTION_DAYS` (default 30) are deleted hourly. `audit_logs` is no longer a grantable subject.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Owner audit API and retention | owner-only read and re-authenticated purge; `audit_logs` removed as a grant; hourly retention sweep | AL-1..AL-6 |
| Reviewer activity rows | one `reviewer.request` row per reviewer request; account kept while it exists; per-session caps | AL-7, AL-8, AL-12, AL-13, AL-14, AL-21 |
| Audit log page | owner `/audit-logs` page with filters, paging, row detail; re-authenticated clean dialog; anonymous setup row | AL-9, AL-10, AL-11, AL-22, AL-23 |
| Reviewer idle end | 5 minutes without an authenticated request ends the pass; `reviewer.idle_end` row; console returns to sign-in with the reason | AL-15..AL-20 |
| e2e runner fixes | runner waits for an API route after restart; spec waits kept green on the one-worker runner | AL-25, AL-32 |

## Structure
```
apps/cms-api/
  src/        audit-log-admin (owner routes), audit retention sweep, reviewer activity recorder,
              reviewer idle end, identity and access token changes, security-audit reads
  test/       unit and integration specs for the above
  prisma/     migrations: remove audit_logs grants; reviewer session end_reason
apps/cms-admin/
  src/        /audit-logs page, clean-audit-logs dialog, reviewer idle end on the console,
              role matrix and token scope editor without audit_logs
apps/e2e/
  tests/      audit log API, page, reviewer activity, reviewer idle end specs
  src/        smoke database helpers, e2e constants
  affected/   selector lists for the affected-e2e run
scripts/      e2e-spec.sh (wait for API route after restart), smoke.sh, dev-stack.sh, release.sh,
              e2e-affected/ (selector)
docs/
  flows/security-audit/, flows/reviewer/, flows/affected-e2e/   flow specs
  modules/cms-api/, modules/cms-admin/, modules/e2e/, MODULES.md  module docs
  global/reference/, global/FLOW.md, global/DECISIONS.md          reference and decisions
  deployments/                                                    release, runbook, config maps, CI/CD
```
Also changed: `SPEC.md`, `CHANGELOG.md`, `package.json`, `AGENTS-SETUP.md`, `apps/e2e/playwright.config.ts`, `apps/cms-admin/vite.config.ts`, `apps/cms-api/.env.example`.

## Major issues
| Issue | Problem | Impact | Root cause | Fix |
|---|---|---|---|---|
| AL-B-security#1 (high) | Malformed JWT crashed cms-api from the activity recorder | Any anonymous client could stop cms-api with one request, repeatedly | jws parses a `typ: JWT` payload without a guard; the `finish` listener had no guard | Token decode returns null on bad input; the listener catches and logs a fixed message; unit and integration cases added |
| AL-D-qc#1 (high) | `reviewer.idle_end` stored the internal session id | Owner filter by reviewer session never returned the idle end; session link pointed to a wrong id | `endSessionIfIdle` returned the integer id only | Returns the account document id; service writes it; integration case covers the filter |

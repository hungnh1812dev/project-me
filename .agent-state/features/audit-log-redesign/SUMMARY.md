# Summary - audit-log-redesign

Base 9dd02b01 · Head 57206e54 · Closed 2026-12-31 · Type Feature

## Overview
The owner's audit log now records who signed in, by which method, from which origin (api, web, admin, system), with which request id and browser, and why a sign-in or change failed. Each row keeps a keyed hash of the IP instead of the address, and writes list the fields they changed (values only where the SA-13 table allows). Owners get the new columns and filters on the log, a per-account sign-in summary (route and page view), and links from an account to its filtered log. The web BFF sends a shared proof secret (optional) so web sign-ins are recorded as `web`.

## Sub-features
- Request context on every row (ALR-1..3): request id, origin, user agent, IP hash; migration `20261231090000_audit_log_request_context`.
- Sign-in method, failure reason and changes for identity, access, reviewer and media writes (ALR-4..9).
- Read model and filters on `GET /audit-logs` (ALR-10); sign-in summary route `GET /audit-logs/sign-ins` with the account id (ALR-11, ALR-17).
- Web BFF proof and visitor user agent (ALR-12); proof secret on every stack and in the deploy docs (ALR-13).
- Owner audit page: columns, filters, row detail (ALR-14) and the Sign-ins view (ALR-15).
- e2e for request context, sign-in summary and changes (ALR-16).

## Structure
- `apps/cms-api` (103 files): `security-audit` module (migration, schema, request context, origin, `changes` allow-list, read model, sign-in summary query and mapper), identity, access, reviewer, media, backups, audit-log-admin, config, integration and architecture tests.
- `apps/web` (17): BFF proof and visitor user agent, env key, session sign-in.
- `apps/cms-admin` (13): audit page, filters, row detail, Sign-ins view.
- `apps/e2e` (12): audit specs, smoke helpers, test map.
- `docs` (16): security-audit flow, global reference, module docs, deploy docs and patch notes.
- `scripts`, `docker-compose.smoke.yml`: proof secret per run.

## Commits
Head: 57206e54. Feature commits in order: dc87e7c9, c6247ac9, 6aa2282c, aaa4e39c, 1b92f801 (FX27 cherry-pick), 037eae99 (FX28 cherry-pick), 201e4c93, 616ca7d4, 5978f859, a3ce4671, d4a0ef93, 11266fa5, 33758fcb, 63605ee4, 1f5141b6, 16447dd3, c37b24d5, 1fb1aef1, 41ceb966, 146f18c9, d44ce629, 6dabcdaf, bc449e73, 2b40e2c4, 6ce334c9, f98d117a, 57206e54.

## Issues found and resolved
None (major issues): no critical or high finding was recorded; the `resolved/` folder is empty.

## Open items
See features.md `## Follow-ups` (audit-log-redesign): the full e2e suite run by hand, the page metadata request (next feature), and two unscheduled cleanups.

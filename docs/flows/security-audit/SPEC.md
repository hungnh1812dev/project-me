---
flow: security-audit
replaces: D15
summary: The security audit log - which events are written and how, reviewer activity rows, the owner-only log page, retention and owner purge
---

# Security audit: spec

Part of the [project spec](../../../SPEC.md). Flow `security-audit`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Behaviour

Every security event (logins, 2FA, passwords, roles, permissions, accounts, tokens, reviewer toggle, media delete, owner setup, seed accounts, re-authentication and backup links) writes an `audit_logs` row in the same transaction as the change. Every request a reviewer makes also leaves one activity row, so the owner can follow what each reviewer did. Only the owner can see or clean the log: on the cms-admin page `/audit-logs` the owner reads the rows newest first with filters, and can delete the rows of a chosen time range. Rows older than the retention period (env, 30 days by default) are deleted by a job. Activity tracking of content edits is separate and pluggable (`none | database`). The decisions are D15 and D31 (Decisions below); the table is `audit_logs` in [data-model.md](../../global/reference/data-model.md).

## Requirements

D15. A new security event is added to the D15 list (an ask-first change) and to this flow's `RULES.md`.

- **SA-1 Owner only.** No role holds any permission on the audit log, not even `read`; only the owner reads and purges it, as a hard owner check on every audit-log route (the D20 pattern), never through a role grant. `audit_logs` stops being a grantable subject: a role permission row (or API token scope) that names it answers `400 PERMISSION_INVALID_SUBJECT`, the cms-admin permission matrix no longer shows it, and one migration deletes the stored rows that name it (they never opened a route: no read route existed). Any other actor on an audit-log route answers `403`. RV-6 is unchanged.
- **SA-2 Read the log.** `GET /audit-logs` (owner) answers the rows newest first, paged as Q10 (`page`, `pageSize` default 20, max 100, `meta { page, pageSize, total }`), with `meta.oldestAt` (the `created_at` of the oldest stored row, `null` when the table is empty). Filters, each optional and combined with AND: a time range (`from`, `to`, ISO date-times, inclusive), an action, an actor type (`account | api_token | system`), and reviewer activity only (the `reviewer.*` rows of SA-4 and `reviewer.session_created`, optionally of one reviewer session). Each row shows its time, action, actor (display name and role of an existing account; "deleted account" when the account is gone; the API token name; "system"), subject, target, IP (as stored; a reviewer row holds the IP HMAC) and metadata (field names and the fixed values D15 allows, shown as stored). A bad filter value answers `400` naming the parameter, never echoing its value. `Cache-Control: no-store`.
- **SA-3 Audit log page.** cms-admin `/audit-logs`, in the side menu's System settings group for the owner only (no other account sees the item, and the route shows the not-allowed state to them): a table of SA-2 rows with the filters above (the time range as a date-time range picker, the action as a select of the known actions, "Reviewer activity" as a toggle), paging, and a row detail that shows the metadata. A row of an old reviewer session links to its entry in the reviewer session log (`/reviewer`, RV-14) when that page is available. Empty, loading and error states follow the cms-admin app rules; texts come from the locale files.
- **SA-4 Reviewer activity.** Every cms-api request made with a reviewer access token, and every `POST /reviewer/pass/token` call made with a valid pass, writes one `reviewer.request` row once the answer is sent, allowed or refused alike (a refusal by the read-only gate RV-7, the request normalisation RV-8, a permission check or a rate limit is recorded too). The row names the reviewer session so the owner can follow one reviewer after the cleanup job has removed its account (RV-14), the method, the route pattern (never the raw path or query string: no parameter value is stored), the subject the route reads when it has one (a content type slug or a system subject) and the answer's status code; its IP is the keyed HMAC of RV-4, never the raw IP. The row is written outside the request's transaction and a failed write never changes the answer: cms-api logs the failure (without the row's content) and answers as usual. Requests of other actors write no activity row.
- **SA-5 Retention.** cms-api reads `AUDIT_LOG_RETENTION_DAYS` at start ([env-vars.md](../../global/reference/env-vars.md)): a whole number of days from 1 to 3650, default 30; any other value stops the start with a config error naming the key. A cms-api job runs every hour and deletes the rows whose `created_at` is older than now minus that many days, in batches, safe to run on several replicas at once. A run that deleted at least one row writes one `audit_log.retention_purged` row (actor type `system`, metadata: the retention days and the number of rows deleted). No other code deletes or updates an audit row, except the owner purge of SA-6.
- **SA-6 Owner purge.** On `/audit-logs` a destructive "Clean audit logs" button (owner only) opens a dialog with a time range whose default is from `meta.oldestAt` to now; the dialog shows how many rows the range holds before the owner confirms, and asks for re-authentication (password and 2FA code, as for a D20 backup link). cms-admin sends `POST /audit-logs/purge` (owner, `{ from, to, password, code }`); cms-api re-authenticates first (the D20 answers and the `auth.reauth_failed` row on a wrong password or code), checks `from <= to <= now` (`400` naming the field otherwise), then in one transaction deletes the rows with `from <= created_at <= to` and writes one `audit_log.purged` row (actor: the owner; metadata: `from`, `to` and the number of rows deleted), and answers `200 { deletedCount }`. The `audit_log.purged` row is written after the range closes, so a purge never deletes its own record. Throttled per actor like the backup links.
- **SA-7 No owner-setup CLI traces.** The owner-setup CLI is gone (OS-1): `owner.created` names channel `setup_page` only, and no doc, constant or test of this flow names a `cli` owner channel. Rows stored before OS-1 keep the metadata they were written with (rows are never rewritten); they leave the table through SA-5 or SA-6. The smoke seed channel `cli_seed` of `account.seeded` and `owner:reset-2fa` (`two_factor.reset_by_operator`) stay.

## Acceptance

Global success criterion of this flow ([ACCEPTANCE.md](../../global/ACCEPTANCE.md)): 18. Flow checks:

1. A role permission save naming `audit_logs` answers `400 PERMISSION_INVALID_SUBJECT`; an admin account gets `403` on `GET /audit-logs` and `POST /audit-logs/purge`, and has no "Audit logs" menu item (SA-1).
2. The owner sees the newest rows first on `/audit-logs`; each filter narrows the list and the total (SA-2, SA-3).
3. A reviewer's allowed `GET` and a refused write each leave one `reviewer.request` row with the route pattern, status and IP HMAC, and no query value; "Reviewer activity" shows them; the rows stay readable after the reviewer account is cleaned up (SA-4).
4. With `AUDIT_LOG_RETENTION_DAYS` unset, a row older than 30 days is gone after the job runs and a newer one stays; a value of `0` or `abc` stops cms-api at start (SA-5).
5. A purge of the default range with a valid re-authentication deletes every earlier row, leaves exactly one `audit_log.purged` row and answers its count; a wrong code deletes nothing and writes `auth.reauth_failed` (SA-6).

## Decisions

**D15 Audit.** `SecurityAuditService` is always on and writes in the same transaction for: login success and failure, 2FA changes, password changes, role, permission and account changes, token create and revoke, reviewer toggle, media delete, owner creation (`owner.created`, channel `setup_page`; SA-7), rejected owner-setup attempts (`owner.setup_rejected`, no token, password or email stored), smoke-seed accounts (`account.seeded`, channel `cli_seed`, metadata = role slug and channel only; D1), the owner purge (`audit_log.purged`, SA-6). Outside a transaction it writes the reviewer activity rows (`reviewer.request`, SA-4) and the retention rows (`audit_log.retention_purged`, SA-5). Activity tracking (content edits) stays pluggable (`none | database`). Audit metadata stores field names only, never values; the only other values are the fixed ones each action names (a channel, a reason, a method, a route pattern, a status code, a range, a count).

**D31 Audit log access, retention and storage (added 2026-12-14, user request "audit-logs").** The audit log stays in the PostgreSQL table `audit_logs` (no file store): a security row must commit or roll back with its change (D15), which only the same database can give; the owner page needs filters, paging and range deletes, which the indexes on `created_at` and `(actor_id, created_at)` already serve; the row survives container restarts and is in the nightly backup (D20); app log files stay for operations only and never hold audit rows. The cost is table growth, which the retention job bounds (SA-5): at 30 days and a few reviewer seats the table holds at most tens of thousands of rows. Reading and purging are the owner's alone as a hard rule (SA-1), and every purge, manual or by retention, leaves its own row (SA-5, SA-6). Reviewer monitoring reuses this table and this page (SA-4) instead of a second store or screen. It amends D15 (the new actions and the rows written outside a transaction).

## Out of scope

- An audit log page or audit log read for any role but the owner (RV-6 and the reviewer "Out of scope" stand).
- Export or download of the audit log; storing audit rows in files or an external log service; an activity row for actors other than reviewers.

## Open questions

None.

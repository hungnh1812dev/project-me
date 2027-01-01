# Security audit: rules

Part of the [project spec](../../../SPEC.md). Flow `security-audit`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

Rules of this flow only. Rules it shares with other flows are in the files under "Also follows"; read them too. A decision id (`D..`) is indexed in [DECISIONS.md](../../global/DECISIONS.md).

## Must

1. Write every event of the D15 list in the same transaction as the change; always on, even when activity tracking is `none` (D15, criterion 18). Written outside a transaction: `reviewer.request`, `audit_log.retention_purged` and `auth.sign_in_blocked` (SA-4, SA-5, SA-22), and the events with no change of their own (a failed sign-in, 2FA step, password change or re-authentication, a rejected owner setup, a backup download link).
2. Store field names only in metadata, never values (D15); the fixed values each action names are the only exception.
3. Check the owner as a hard rule on every audit-log route, never through a role grant (SA-1).
4. Leave one row for every deletion of audit rows: `audit_log.purged` in the purge's transaction, `audit_log.retention_purged` after a retention run that deleted rows (SA-5, SA-6).
5. Re-authenticate before any owner purge (SA-6).
6. Take a row's request context (request id, origin, user agent, IP hash) from the one request-scoped context of `SecurityAuditService`, never from a caller's argument; decide the origin only by the SA-9 rule (SA-8, SA-9).
7. Store a changed value in `changes` only when the SA-13 table allows it for that action; any other value is `redacted` (SA-13).
8. Write `auth.refreshed` in the transaction of the rotation and `reviewer.session_ended` in the transaction of the end (SA-16, SA-17).
9. Count in the activity statistics only the actions of the SA-19 allowlist, answer every caller the same, and check session, permission and rate limit before the cache (SA-18..SA-20).
10. Store blocked sign-ins as a count per minute and reason, never a row per request (SA-22).

## Must never

1. Store tokens, passwords, codes, setup tokens or presigned URLs in a row (D15, D20).
2. Make `audit_logs` grantable to a role or an API token (SA-1).
3. Update an audit row, or delete one outside the retention job and the owner purge (SA-5, SA-6).
4. Store a raw path, a query string, a parameter value or a raw IP in a `reviewer.request` row; or let its write fail or delay the reviewer's answer (SA-4).
5. Write audit rows to a file or a second store (D31).
6. Store a raw IP in a new row of any action, or take the origin from a header or field the client chooses (SA-9, SA-10).
7. Keep a stored counter of sign-ins or failures; counts come from the rows (SA-12, SA-23). The count of blocked sign-ins in an `auth.sign_in_blocked` row is the only exception (SA-22).
8. Log, echo or send to the browser the web BFF proof secret (SA-15).
9. Answer a row, an actor, a sign-in, a failure or the current day through `GET /activity-stats` (SA-18, SA-19).
10. Show a sign-in number or alert to anyone but the owner (SA-23, SA-24).

## Ask first

- Adding, removing or renaming an audit action (a change to D15).
- Changing the retention default or bounds of `AUDIT_LOG_RETENTION_DAYS`, or the actors that leave activity rows (SA-4, SA-5).
- Adding a stored value to the SA-13 table, a sign-in method, a failure reason or an origin value (SA-9, SA-11, SA-13).
- Adding an action or a count to the SA-19 allowlist.
- Changing an alert threshold (SA-23).

## Also follows

- [global/RULES.md](../../global/RULES.md): boundaries (no OTPs, tokens or passwords in logs).
- [apps/cms-api/RULES.md](../../apps/cms-api/RULES.md): module directions (`security-audit` imports `access` core types only).

---
flow: security-audit
modules: apps/cms-api/src/modules/security-audit, apps/cms-api/src/modules/identity, apps/cms-api/src/modules/access, apps/cms-api/src/modules/media, apps/cms-api/src/modules/reviewer, apps/cms-api/src/modules/backups, apps/cms-api/src/modules/audit-log-admin, apps/cms-api/src/infrastructure/scheduling, apps/cms-api/src/config, apps/cms-admin/src/features/access, apps/cms-admin/src/features/audit-logs, apps/cms-admin/src/views/audit-logs, apps/cms-admin/src/views/status, apps/web/src/apis/server
---

# Security audit: flow

Part of the [project spec](../../../SPEC.md). Flow `security-audit`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Actors

- **Any module with a security event**: writes the row in its own transaction.
- **Reviewer**: each of its document reads and refused requests leaves an activity row (SA-4).
- **Retention job**: deletes rows past the retention period (SA-5).
- **Owner**: reads and purges the log on `/audit-logs` and reads the sign-in summary and statistics (SA-1..SA-3, SA-6, SA-12, SA-23); no other role can.
- **Any role holding `activity_stats: read`**, a reviewer included: reads the activity counts on the home page, never the log (SA-18, SA-19).
- **Web BFF**: proves itself to cms-api and passes the visitor's user agent (SA-15).

## Steps

1. A request reaches cms-api (from cms-admin, from the web BFF with its proof and the visitor's user agent, SA-15, or from any other caller). After the request id is given, the security-audit context middleware keeps the request id, the origin (SA-9), the capped user agent and the IP hash (SA-10) in the request-scoped context (SA-8).
2. A use case changes security state (for example a role's permissions).
3. In the same transaction it calls `SecurityAuditService` with the action, subject, target, metadata (field names only, never values; emails as HMAC), for a sign-in the method and the failure reason (SA-11), for a security change its `changes` (SA-13); the service adds the request context itself.
4. The row commits or rolls back with the change. An event with no change of its own (a failed sign-in or re-authentication, a backup download link) writes a standalone row.
5. A reviewer request that reads documents or is refused: once the answer is sent, the reviewer module's activity recorder (`ReviewerActivity.middleware.ts`) writes one `reviewer.request` row outside any transaction, with the context of that request; a failed write is logged and changes nothing (SA-4).
6. Every hour the retention job deletes the rows older than `AUDIT_LOG_RETENTION_DAYS` in batches and, when it deleted any, writes `audit_log.retention_purged` with origin `system` (SA-5).
7. The owner opens `/audit-logs`; cms-admin calls `GET /audit-logs` with the chosen filters and page (SA-2, SA-3, SA-14), or `GET /audit-logs/sign-ins` for the "Sign-ins" view (SA-12).
8. The owner cleans a range: the dialog starts at `meta.oldestAt` .. now and shows the row count of the range; on confirm with password and code cms-admin calls `POST /audit-logs/purge`; cms-api re-authenticates, then deletes the range and writes `audit_log.purged` in one transaction (SA-6).
9. A caller holding `activity_stats: read` opens the home page; cms-admin calls `GET /activity-stats`; cms-api checks the session, the grant and the rate limit, then answers the counts from its 10-minute cache or computes them once from the allowlisted rows (SA-18..SA-21). A purge or a retention run drops the cache.
10. A sign-in request refused by the rate limit or the human check is counted in memory; every minute a job writes the counts as `auth.sign_in_blocked` rows (SA-22).
11. The owner opens the home page; cms-admin calls `GET /audit-logs/sign-in-stats`; cms-api answers the counts, signals and alerts from its 1-minute cache or computes them once (SA-23, SA-24).

```mermaid
sequenceDiagram
  participant UC as use case (any module)
  participant SA as SecurityAuditService
  participant DB as PostgreSQL
  UC->>DB: begin transaction
  UC->>DB: change (role, token, password, ...)
  UC->>SA: record(unit, { actor, action, subject, targetId, metadata: field names only })
  SA->>DB: insert audit_logs row
  UC->>DB: commit (both or neither)
```

### A reviewer request

```mermaid
sequenceDiagram
  participant R as Reviewer
  participant API as cms-api
  participant MW as reviewer activity middleware
  participant DB as audit_logs
  R->>API: document read, or a request that is refused
  API-->>R: answer (allowed or refused)
  API->>MW: answer sent
  MW->>DB: one reviewer.request row up to the per-session limit, outside any transaction
  Note over MW,DB: a failed write is logged and changes nothing
```

### Blocked sign-ins

```mermaid
flowchart LR
  req[sign-in request] --> gate{rate limit and human check}
  gate -- refused --> mem[count in memory]
  mem -- every minute --> job[job] --> row[("auth.sign_in_blocked rows")]
  gate -- passed --> auth[normal sign-in, audited by the use case]
```

### Retention and purge

```mermaid
sequenceDiagram
  actor O as Owner
  participant API as cms-api
  participant DB as audit_logs
  loop every hour
    API->>DB: delete rows older than AUDIT_LOG_RETENTION_DAYS, in batches
    opt rows were deleted
      API->>DB: audit_log.retention_purged (origin system)
    end
  end
  O->>API: POST /audit-logs/purge (from, to, password, code)
  alt re-authentication fails
    API-->>O: refused
  else ok
    API->>DB: delete the range + audit_log.purged, one transaction
    API-->>O: 200 deletedCount
  end
```

### Reading the log and the statistics

```mermaid
flowchart LR
  owner([Owner]) --> list["GET /audit-logs, /audit-logs/sign-ins"] --> db[(audit_logs)]
  owner --> si["GET /audit-logs/sign-in-stats"] --> c1{1 min cache?} -- miss --> db
  viewer(["activity_stats: read"]) --> act["GET /activity-stats"] --> c2{10 min cache?} -- miss --> db
```

## Modules in this flow

<!-- flow-modules:start (generated by .claude/bin/module-index from `modules:`; edit only the Role column) -->
<!-- prettier-ignore-start -->

| Module | Role in this flow | Doc |
|---|---|---|
| `apps/cms-api/src/modules/security-audit` | `SecurityAuditService`, `writeAuditLog`, audit actions and reasons, email and IP HMAC, the request context middleware and origin rule, the `changes` allow-list, the user agent rule table; owner read, sign-in summary and purge of the log, retention use case; the blocked sign-in counts and their job, the activity and sign-in statistics with their caches (SA-2, SA-5, SA-6, SA-8..SA-14, SA-18..SA-20, SA-22, SA-23) | [security-audit.md](../../modules/cms-api/security-audit.md) |
| `apps/cms-api/src/modules/identity` | Writes login, 2FA, password, owner, seed and re-authentication events with their sign-in method and failure reason (SA-11); counts refused sign-in requests (SA-22); re-authenticates the owner purge (SA-6) | [identity.md](../../modules/cms-api/identity.md) |
| `apps/cms-api/src/modules/access` | Writes role, permission, account and token events with their `changes` (SA-13); `audit_logs` is no grantable subject (SA-1) | [access-control.md](../../modules/access-control.md) |
| `apps/cms-api/src/modules/media` | Writes media delete and replace events | [media.md](../../modules/cms-api/media.md) |
| `apps/cms-api/src/modules/reviewer` | Writes reviewer toggle and session end events (SA-16); records reviewer document reads and refused requests through `SecurityAuditService` (SA-4) | [reviewer.md](../../modules/cms-api/reviewer.md) |
| `apps/cms-api/src/modules/backups` | Writes backup link events | [backups.md](../../modules/backups.md) |
| `apps/cms-api/src/modules/audit-log-admin` | Owner routes `GET /audit-logs`, `GET /audit-logs/sign-ins`, `GET /audit-logs/sign-in-stats`, `POST /audit-logs/purge`; re-authenticates the purge (SA-1, SA-2, SA-6, SA-12); the shared counts route `GET /activity-stats` (SA-18) | [audit-log-admin.md](../../modules/cms-api/audit-log-admin.md) |
| `apps/cms-api/src/infrastructure/scheduling` | Runs the hourly retention job (SA-5) | [scheduling.md](../../modules/cms-api/scheduling.md) |
| `apps/cms-api/src/config` | Reads and checks `AUDIT_LOG_RETENTION_DAYS` (SA-5) and `WEB_BFF_PROOF_SECRET` (SA-15) | [config.md](../../modules/cms-api/config.md) |
| `apps/cms-admin/src/features/access` | Permission matrix without the `audit_logs` row (SA-1) | [access.md](../../modules/cms-admin/access.md) |
| `apps/cms-admin/src/features/audit-logs` | Client of the audit log, sign-in summary, purge and sign-in statistics for the owner and of the activity statistics; gives the owner-only menu item (SA-2, SA-3, SA-6, SA-12, SA-14, SA-21, SA-24) | [audit-logs.md](../../modules/cms-admin/audit-logs.md) |
| `apps/cms-admin/src/views/audit-logs` | The `/audit-logs` page: filters, paging, row detail and the Sign-ins view (SA-3, SA-14) | [views-audit-logs.md](../../modules/cms-admin/views-audit-logs.md) |
| `apps/cms-admin/src/views/status` | Shows the activity charts on the home page to a caller holding `activity_stats: read` (SA-21) and the sign-in security section to the owner (SA-24) | [views-status.md](../../modules/cms-admin/views-status.md) |
| `apps/web/src/apis/server` | Adds the BFF proof and the visitor's user agent to each cms-api call it makes for a visitor (SA-15) | [apis-server.md](../../modules/web/apis-server.md) |

<!-- prettier-ignore-end -->
<!-- flow-modules:end -->

---
flow: reviewer
modules: apps/cms-api/src/modules/reviewer, apps/cms-api/src/modules/access, apps/cms-api/src/modules/identity, apps/cms-api/src/modules/security-audit, apps/cms-admin/src/features/reviewer, apps/cms-admin/src/views/reviewer-sessions, apps/cms-api/src/modules/human-check, apps/cms-api/src/modules/media, apps/cms-api/src/modules/documents, apps/cms-api/src/modules/graphql, apps/cms-api/src/modules/backups, apps/cms-admin/src/features/auth, apps/cms-admin/src/features/access, apps/cms-admin/src/views/login, packages/form-commons/src/components/forms, packages/form-commons/src/human-check
---

# Reviewer: flow

Part of the [project spec](../../../SPEC.md). Flow `reviewer`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Actors

- **Visitor**: enters as a reviewer and reads the console.
- **Owner**: grants the `reviewer` role its reads, turns the toggle on or off and reads the session log.
- **Cloudflare Turnstile**: the human check (form `reviewer-enter`, D25).

## Steps

1. The cms-admin sign-in page calls `GET /reviewer/status`; the "Explore as a reviewer" button shows only while it answers `enabled` and `isOpen` (RV-1).
2. The visitor chooses a role, may write a note, and passes the human check; cms-admin sends `POST /reviewer/sessions` `{ visitorRole, note, turnstileToken }` (RV-2).
3. cms-api applies the per-IP attempt rate limit first, then checks the deploy switch (404 while off), then the human check, then the strict body; it sanitises the note, works out the reviewer key (RV-4) and, under the advisory lock, the seats (RV-5); it creates an ephemeral `reviewer` account and a `reviewer_sessions` row, sets the pass cookie and answers `{ accessToken, expiresAt, readableSubjects, idleTimeoutSeconds }` (RV-3, RV-10, RV-16).
4. cms-admin keeps the token in memory as a reviewer session and shows only the screens of `readableSubjects` (RV-13). Before sending a request whose token expires within 60 s (or after a `401`), and after a reload, it calls `POST /reviewer/pass/token` with the cookie; a refused pass ends the reviewer session (RV-3); `401 REVIEWER_SESSION_IDLE` ends it with the idle message, and so does the console's own pass check once `idleTimeoutSeconds` passed since its last request (RV-16).
5. Each reviewer request first has its token checked, which also asks the reviewer module whether the session is still open: a session past its idle moment ends idle and the request answers `401 REVIEWER_SESSION_IDLE`, an ended one `401`; otherwise the request moves `last_active_at` (RV-16). It then counts the reviewer rate limit, passes the read-only gate (RV-7) and the request normalisation (RV-8), then the permission and field checks (RV-6, RV-9); the owning module answers its reviewer view with placeholder media (RV-10..RV-12). Once answered, a document read or a refused request leaves one reviewer activity row, up to a per-session limit; other successful requests leave none (security-audit SA-4).
6. "End review" calls `DELETE /reviewer/pass`; the seat stays held for the release delay, then frees (RV-5). A closed tab, or a reviewer who sends no request for the idle length, ends idle at the idle moment: token and pass refused, seat free at once, one `reviewer.idle_end` row (RV-16).
7. The owner reads `GET /reviewer/sessions` on `/reviewer` (RV-14); turning the toggle off ends every session and frees every seat; the idle job ends the sessions past their idle moment (RV-16); a cleanup job removes the accounts whose passes ended and whose seats are free.

```mermaid
sequenceDiagram
  actor V as Visitor
  participant L as cms-admin sign-in page
  participant C as Reviewer / ReviewerPass controllers
  participant H as human-check
  participant S as ReviewerAccessService
  participant DB as PostgreSQL
  participant G as reviewer route gate (access)
  participant M as documents / content-types / media / graphql / backups / identity / access / audit-log-admin
  L->>C: GET /reviewer/status
  C-->>L: { enabled, isOpen }
  V->>L: role, optional note, human check
  L->>C: POST /reviewer/sessions { visitorRole, note, turnstileToken }
  C->>H: verify form reviewer-enter (fail closed)
  C->>S: createSession(input, ip, userAgent, pass?)
  S->>S: sanitise note, reviewer key, seats under the advisory lock
  S->>DB: ephemeral reviewer account + reviewer_sessions row (pass hash)
  S-->>L: Set-Cookie pass (Path=/api/v1/reviewer) + { accessToken, expiresAt, readableSubjects, idleTimeoutSeconds }
  L->>G: GET read route with the Bearer token
  G->>M: marked route and read method only, else 403 REVIEWER_READ_ONLY
  M-->>L: reviewer view, placeholder media
  L->>C: POST /reviewer/pass/token (cookie, Origin) for an expiring token or after reload
  C-->>L: fresh token, or 401 REVIEWER_PASS_INVALID / REVIEWER_SESSION_IDLE with the cookie cleared
  L->>C: DELETE /reviewer/pass ("End review")
```

### Who gets a seat

```mermaid
flowchart TD
  req([POST /reviewer/sessions]) --> on{feature on, configured and switched on?}
  on -- no --> off([refused])
  on -- yes --> lock[advisory lock on session creation]
  lock --> same{holds a seat already, same reviewer key?}
  same -- yes --> create[end replaced sessions and free their seats, create account + session, audit]
  same -- no --> ip{fewer than 2 seats held from this IP?}
  ip -- no --> ipl([429 REVIEWER_IP_LIMITED + Retry-After])
  ip -- yes --> cap{fewer than 5 seats held?}
  cap -- no --> full([429 REVIEWER_CAPACITY_REACHED + Retry-After])
  cap -- yes --> create
  create --> ok([201 token + pass cookie])
```

### One session from entry to cleanup

```mermaid
stateDiagram-v2
  [*] --> Open: entry
  Open --> Open: request, token renewal
  Open --> Left: End review (DELETE /reviewer/pass)
  Open --> Replaced: same reviewer enters again
  Open --> Idle: no request for 5 min (request check or idle job)
  Open --> SwitchedOff: owner turns reviewer access off
  Open --> Expired: pass end, 48 h after entry
  Left --> Removed: pass ended and seat free (cleanup job)
  Replaced --> Removed
  Idle --> Removed
  SwitchedOff --> Removed
  Expired --> Removed
```

## Modules in this flow

<!-- flow-modules:start (generated by .claude/bin/module-index from `modules:`; edit only the Role column) -->
<!-- prettier-ignore-start -->

| Module | Role in this flow | Doc |
|---|---|---|
| `apps/cms-api/src/modules/reviewer` | Entry, note sanitising, pass cookie, seats, idle end and its job, reviewer toggle, owner log, cleanup job | [reviewer.md](../../modules/cms-api/reviewer.md) |
| `apps/cms-api/src/modules/access` | Reviewer role read-only rows, `backups` subject, reviewer route gate, `readableSubjects`, reviewer views of roles and accounts, masking | [access-control.md](../../modules/access-control.md) |
| `apps/cms-api/src/modules/identity` | Reviewer access tokens (account access lifetime), `Origin` guard for the pass routes, `/auth/me` reviewer view; refuses reviewer accounts while the switch is off; asks the reviewer module on each reviewer token whether its session is open (RV-16) | [identity.md](../../modules/cms-api/identity.md) |
| `apps/cms-api/src/modules/security-audit` | Audit rows for the reviewer toggle and session start (D15) and session end (SA-16), one activity row per reviewer document read or refused request (SA-4), the `reviewer.idle_end` row (RV-16) | [security-audit.md](../../modules/cms-api/security-audit.md) |
| `apps/cms-admin/src/features/reviewer` | Reviewer entry, switch and session log client | [reviewer.md](../../modules/cms-admin/reviewer.md) |
| `apps/cms-admin/src/views/reviewer-sessions` | Reviewer switch and reviewer session log page (`/reviewer`) | [reviewer-sessions.md](../../modules/cms-admin/reviewer-sessions.md) |
| `apps/cms-api/src/modules/human-check` | The `reviewer-enter` human check on the entry route (D25) | [human-check.md](../../modules/cms-api/human-check.md) |
| `apps/cms-api/src/modules/media` | Placeholder route and placeholder URLs for reviewers | [media.md](../../modules/cms-api/media.md) |
| `apps/cms-api/src/modules/documents` | Placeholder richtext images and media fields in reviewer answers | [documents.md](../../modules/cms-api/documents.md) |
| `apps/cms-api/src/modules/graphql` | Introspection refused and placeholder media for reviewers | [graphql.md](../../modules/graphql.md) |
| `apps/cms-api/src/modules/backups` | Backups view without keys or file names for non-owner readers | [backups.md](../../modules/backups.md) |
| `apps/cms-admin/src/features/auth` | Reviewer session kind: start, renew from the pass, restore on reload, leave, idle end and its message (RV-16) | [auth.md](../../modules/cms-admin/auth.md) |
| `apps/cms-admin/src/features/access` | Caller access from `readableSubjects`, read-only flag | [access.md](../../modules/cms-admin/access.md) |
| `apps/cms-admin/src/views/login` | "Explore as a reviewer" button and entry dialog | [login.md](../../modules/cms-admin/login.md) |
| `packages/form-commons/src/components/forms` | `RichtextInput` with a limited `tools` list for the note | [forms.md](../../modules/form-commons/forms.md) |
| `packages/form-commons/src/human-check` | `reviewer-enter` form id and the Turnstile kit | [human-check.md](../../modules/form-commons/human-check.md) |

<!-- prettier-ignore-end -->
<!-- flow-modules:end -->

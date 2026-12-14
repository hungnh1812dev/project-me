# Reviewer console
Done: 2026-12-13 · Commits: 508273c0..8efe31c3 · Apps / packages: cms-api, cms-admin, form-commons, e2e

## Overview
A visitor can open a read-only reviewer console from the sign-in page: they leave a short rich text note and pass a human check, and get a 48 h reviewer pass. At most 5 reviewers are active at once (2 per IP), and the owner sees each reviewer's note, seat and end time in a log. A reviewer sees only the content, media, roles, accounts and backups the owner granted, with no internal data, and can end the review at any time.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Entry and seats | Sanitised note behind the `reviewer-enter` check, 48 h pass cookie, 15-minute tokens, 5 seats (2 per IP), owner log | RVC-1..5 |
| Reviewer permissions | Empty reviewer role, read-only gate by default, field-lock matrix over REST and GraphQL | RVC-6..8 |
| Reviewer views | Reduced `/auth/me`, roles and accounts views, backups without keys, placeholder media, response walk | RVC-9..12 |
| cms-admin console | Entry and renewal client, reviewer session in auth, sign-in entry, read-only screens, "End review", owner log note, locked masked fields | RVC-13..19, RVC-22 |
| Docs, e2e and attacker pass | Changelog and runbook, e2e specs (entry, API lock, shell), renewal keeps the session on network failure, screen fixes | RVC-20..21, RVC-23..26 |

## Structure
- apps/cms-api (120 files): reviewer entry, seats, pass and token modules; reviewer read gate and field locks; reviewer views of auth, roles, accounts, backups and media; migrations for reviewer columns and reviewer role rows; response walk tests
- apps/cms-admin (89 files): reviewer client, auth session kind, entry dialog, reviewer console screens (read-only lists, documents, media, accounts, backups, roles, status), owner reviewer log
- packages/form-commons (12 files): `reviewer-enter` form id; `RichtextInput` tools list
- apps/e2e (13 files): reviewer console, shell and API lock specs; contract constants
- docs/modules (28), docs/flows (4), docs/global (3), docs/apps (2), docs/deployments (1), CHANGELOG.md: module docs, reviewer flow docs, ADR and runbook updates

## Major issues
| Issue | Problem | Impact | Root cause | Fix |
|---|---|---|---|---|
| feature-qc#1 (high, qc) | Integration tests expect 403 where a reviewer now gets 404 | Tier 1 integration run red (2 suites, 5 tests); no product defect | The tests were not updated with the guard change | Expectations updated to 404 for the reviewer (anonymous and editor stay 403), raw-value assertions kept |
| RVC-B-qc#2 (critical, qc) | Production image fails at boot: express not resolvable | The full stack did not start; no e2e spec could run | The import resolved only through the dev tree's hoisting, so tier 1 passed | The middleware loads express through `createRequire` from `@nestjs/platform-express`; no new dependency |
| RVC-B-security#1 (low, security-qc) | Body-parser header errors answered 500 | Any caller could raise 5xx noise and error logs before auth; no data exposure | `describeError` mapped only `entity.parse.failed` and `entity.too.large` | Encoding and charset errors map to 415, size and abort errors to 400, with fixed messages |

# remove-owner-cli
Done: 2026-12-13 · Commits: f86b8e72..fd81e8b5 · Apps / packages: cms-api, scripts, docs

## Overview
The `owner:bootstrap` CLI and the `OWNER_EMAIL` / `OWNER_DISPLAY_NAME` keys are removed. `POST /setup/owner` is the only way to create the owner. Both test stacks create the stack owner through that route with the shared test token. The `owner.created` audit row has one channel, `setup_page`. This is a Break: operators drop the CLI from runbooks and env, and recreate a lost owner with `OWNER_SETUP_TOKEN` on `/setup`.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Owner setup route only | No CLI or env key creates an owner; stacks use the route | ROC-1, ROC-2 |
| One audit channel | `owner.created` keeps channel `setup_page` only | ROC-3 |
| Docs and runbook | Docs and operator patch note name only the setup route | ROC-4 |
| Test rename | Test-local owner email constants renamed | DR1 |
| Stale comment | CLI mention removed from a doc comment | DR2 |

## Structure
- `apps/cms-api/src/modules/identity/` - `cli/` owner command, file and spec removed; `application/OwnerBootstrap.service.ts` kept behind `OwnerSetupService`
- `apps/cms-api/src/modules/security-audit/` - channel list holds `setup_page` only
- `apps/cms-api/test/` - integration specs and fixture updated; architecture rule added
- `scripts/` - stack seeding through `POST /setup/owner`; smoke owner section updated
- `docs/` - flow, module, deployment and runbook docs; new `docs/apps/cms-api/patch-cms-api-unreleased.md`

## Major issues
None

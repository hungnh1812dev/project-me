# DevOps patch: cms-api, unreleased

What the deploy repo drops now that the owner is created only through the setup route ([owner-setup flow](../../flows/owner-setup/SPEC.md) OS-1). The repo version is set at the release; `release-tag` renames this note to it.

| Item              | Deploy repo object                                | Change                                                                      | Target state                                                                                 |
| ----------------- | ------------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 1. Owner CLI job  | any Job, CronJob, init step or runbook step       | remove every `owner:bootstrap` call; the command no longer exists           | [devops-runbook.md](../../deployments/devops-runbook.md) section 5.1                         |
| 2. Owner env keys | `cms-api-config`, `cms-api-secrets`, any env file | remove `OWNER_EMAIL` and `OWNER_DISPLAY_NAME`; cms-api no longer reads them | [secrets.md](../../deployments/secrets.md), [configmaps.md](../../deployments/configmaps.md) |

## Lost owner

An install with no live owner row: set `OWNER_SETUP_TOKEN` in `cms-api-secrets`, roll out cms-api, create the owner on `https://admin.<domain>/setup`, then remove the token and restart. Steps: [devops-runbook.md](../../deployments/devops-runbook.md) section 5.1. `owner:reset-2fa` is unchanged.

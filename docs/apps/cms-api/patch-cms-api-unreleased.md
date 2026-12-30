# DevOps patch: cms-api, unreleased

What the deploy repo drops now that the owner is created only through the setup route ([owner-setup flow](../../flows/owner-setup/SPEC.md) OS-1), and the one data step of removing the `page-cv-a` content type. The repo version is set at the release; `release-tag` renames this note to it.

| Item              | Deploy repo object                                | Change                                                                                                                         | Target state                                                                                 |
| ----------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| 1. Owner CLI job  | any Job, CronJob, init step or runbook step       | remove every `owner:bootstrap` call; the command no longer exists                                                              | [devops-runbook.md](../../deployments/devops-runbook.md) section 5.1                         |
| 2. Owner env keys | `cms-api-config`, `cms-api-secrets`, any env file | remove `OWNER_EMAIL` and `OWNER_DISPLAY_NAME`; cms-api no longer reads them                                                    | [secrets.md](../../deployments/secrets.md), [configmaps.md](../../deployments/configmaps.md) |
| 3. Migration 0042 | init container `migrate` (no manifest change)     | none to the objects; the rollout runs `0042_page_cv_a_delete.sql`, which drops the `content.page_cv_a*` tables with their rows | [database.md](../../deployments/database.md), [backups.md](../../deployments/backups.md)     |

## Lost owner

An install with no live owner row: set `OWNER_SETUP_TOKEN` in `cms-api-secrets`, roll out cms-api, create the owner on `https://admin.<domain>/setup`, then remove the token and restart. Steps: [devops-runbook.md](../../deployments/devops-runbook.md) section 5.1. `owner:reset-2fa` is unchanged.

## Removed content type page-cv-a (migration 0042)

- **No deploy repo object changes.** The `migrate` init container applies `apps/cms-api/content/migrations/0042_page_cv_a_delete.sql` on the first rollout of this release. It drops the eight `content.page_cv_a*` tables and every row in them; the web route `/cv/<id>`, its BFF route and the `page-cv-a` type are gone, so no client reads them.
- **Order:** take a database dump first ([backups.md](../../deployments/backups.md)), then roll out cms-api (the init container migrates), then web and cms-admin.
- **Checks:** the init container ends without error; `GET /content/page-cv-a` answers 404 and `content.page_cv_a` no longer exists; `GET /content-types` lists no `page-cv-a`. A role or API token that still names `page-cv-a` grants nothing.
- **Rollback:** the migration is not reversible. Restore the pre-rollout dump and redeploy the previous cms-api image; a dropped CV-A document comes back only from that dump.

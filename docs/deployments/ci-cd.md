# CI/CD

GitHub Actions. Workflows live in `.github/workflows/`, helper scripts in `.github/scripts/`. The workflows follow the configuration of the owner's earlier deployment, adapted for this repo (section 8). Running the same checks on your machine: [run-checks-locally.md](../guidelines/run-checks-locally.md).

Status: **ready** in code (the routing tests `affected.test.sh` and `pins-check.test.sh` pass locally); the pipeline shape is **verified earlier** on the owner's earlier deployment; **not run** from this repo on GitHub yet (blocker B4, [devops-runbook.md](devops-runbook.md)).

## 1. Flow

```
push to develop / staging / main, or an app tag <app>@<x.y.z> (one app, no change detection)
  -> changes (turbo query affected, .github/scripts/affected.sh; on a tag only the tag's app, release-apps.sh)
  -> repo          version pins check + format:check always; dependency audit on develop, main and tags
  -> cms-api       Checks -> Build   (when cms-api is affected); Integration tests too on a tag
  -> cms-admin     Checks -> Build   (when cms-admin is affected; app-checks.yml)
  -> web           Checks -> Build   (when web is affected; app-checks.yml)
  -> publish-gate  one job, runs publish-gate.sh: which apps publish (waits for repo and every app flow)
  -> publish-<app> (needs only publish-gate) image -> (tag run only) manifest -> deploy bump
```

How deep a run goes depends on the event (one table in `.github/scripts/pipeline-target.sh`):

| Event                    | Checks | Build   | Image                  | Push, tag, deploy bump | Environment  |
| ------------------------ | ------ | ------- | ---------------------- | ---------------------- | ------------ |
| push `develop`           | yes    | skipped | -                      | -                      | none         |
| push `staging`           | yes    | yes     | -                      | -                      | none         |
| push `main`              | yes    | yes     | built and guarded only | -                      | `production` |
| push tag `<app>@<x.y.z>` | yes    | yes     | yes                    | yes                    | `production` |

Release images come only from an app tag `<app>@<x.y.z>` (`cms-api`, `cms-admin`, `web`) made by `scripts/release.sh` (`bump` on `develop`: versions and `CHANGELOG.md`; `tag` and `publish` on `main` after the merge), see [release.md](release.md) section 3, [ADR 0016](../adr/0016-tag-driven-release-ci.md) and D29 ([ADR 0031](../adr/0031-app-tag-release.md)). There is no repo tag. Each pushed app tag starts its own run that releases that one app. e2e is not deployed and has no release tag.

- The app flows never depend on each other, so one failing app does not skip or block another.
- Docker compose is local-test only (`docker-compose.smoke.yml`); no CI workflow or CI script runs it.
- e2e (Playwright) never runs in CI: run `SMOKE_E2E=1 pnpm smoke` locally before pushing to `staging` or `main` ([run-checks-locally.md](../guidelines/run-checks-locally.md)).
- The `pull_request` trigger is commented out in `ci.yml`, so checks run only after a push to one of the three branches or an app tag.

## 2. Jobs

| Job                         | What it runs                                                                                                                                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `changes`                   | lists affected apps (`apps`, `<app>_affected`, `<app>_image`; on a tag only the tag's app, from `release-apps.sh`) and resolves the depth (`pipeline-target.sh`); routing is tested by `bash .github/scripts/affected.test.sh` |
| `repo`                      | `.github/scripts/pins-check.sh` (Turbo, Node and PostgreSQL pins agree), `pnpm format:check`; on `develop`, `main` and tags `pnpm audit --prod --audit-level high`                                                             |
| `cms-api` Checks            | `turbo run typecheck lint`, `test:unit`, `apps/cms-api/backup/nightly-backup.test.sh`, `content:generate -- --check`, `graphql:print-schema -- --check`, `contract:print -- --check`                                           |
| `cms-api` Integration tests | `test:integration` (Testcontainers on the runner's Docker); app tags only; gates `publish cms-api`; not a required check on `main`                                                                                             |
| `cms-admin` Checks          | `turbo run typecheck lint`, `pnpm --filter @abyss/cms-admin test`                                                                                                                                                              |
| `web` Checks                | `turbo run typecheck lint`, `pnpm --filter @abyss/web test`                                                                                                                                                                    |
| `<app>` Build               | `pnpm turbo run build --filter=@abyss/<app>` (no Docker image here)                                                                                                                                                            |
| `publish-gate`              | `.github/scripts/publish-gate.sh` (the publish rule, tested by `bash .github/scripts/publish-gate.test.sh`): `should_publish_<app>` per app, plus the `changes` values the publish jobs read (section 4)                       |
| `publish-<app>`             | `_publish.yml`: per-platform image (build, non-root guard, cms-api backup tools guard, admin bundle check; push by digest on a tag run only), manifest, deploy bump (section 4)                                                |

**Change detection.** `turbo.json` `build.inputs` excludes docs and tests, so a docs or test only change runs checks and build but gets no new image (`<app>_image=false`). A change to `.github/workflows/cms-api.yml` re-runs cms-api, `app-checks.yml` re-runs cms-admin and web; `ci.yml`, `_publish.yml` and `.github/scripts/**` re-run all apps. A new branch or a force push treats every app as affected.

**Version pins.** Turbo is pinned in `ci.yml` (`TURBO_VERSION`), each `apps/*/Dockerfile` (`ARG TURBO_VERSION`) and the root `package.json`; the Node major in `.nvmrc` and each Dockerfile (`ARG NODE_IMAGE`); the PostgreSQL major in `apps/cms-api/Dockerfile` (`ARG POSTGRES_MAJOR`), `docker-compose.smoke.yml`, `docker-compose.dev.yml` and `apps/cms-api/test/fixtures/Postgres.fixture.ts`. The `repo` job fails on any mismatch, so a bump edits all of them in one commit.

## 3. Branches, environments, images

| Event                    | GitHub Environment | Image platform | Runner         | Deploy repo branch bumped |
| ------------------------ | ------------------ | -------------- | -------------- | ------------------------- |
| push `develop`           | none               | none           | none           | none                      |
| push `staging`           | none               | none           | none           | none                      |
| push `main`              | `production`       | `linux/amd64`  | `ubuntu-24.04` | none (image not pushed)   |
| push tag `<app>@<x.y.z>` | `production`       | `linux/amd64`  | `ubuntu-24.04` | `main` (that app)         |

| Image                                        | Port | User | Used by                                                                                                         |
| -------------------------------------------- | ---- | ---- | --------------------------------------------------------------------------------------------------------------- |
| `ghcr.io/hungnh1812dev/project-me/cms-api`   | 3000 | 1000 | both cms-api containers, init `migrate` and main `cms-api`, and the `postgres-backup` CronJob, with **one tag** |
| `ghcr.io/hungnh1812dev/project-me/web`       | 8080 | 1000 | public site (Next.js standalone)                                                                                |
| `ghcr.io/hungnh1812dev/project-me/cms-admin` | 8080 | 101  | admin console (nginx)                                                                                           |

- Tags: a release image is tagged `<app version>` only (for example `cms-api:0.0.2`), immutable, no moving tag; it is pushed by the run of its app tag `<app>@<x.y.z>` (`.github/scripts/release-apps.sh` releases the tag's app with no change detection; it refuses an app that is not deployed, a version that is not x.y.z or differs from `apps/<app>/package.json` at the tagged commit, and a commit not on `origin/main`) and the deploy repo `main` is bumped. Branch pushes push nothing (ADR 0016).
- Each app is bumped only by its own app tag, so the three apps can sit on different tags.
- Git tags: one `<app>@<x.y.z>` per released app (it starts that app's release run); no repo tag `v<x.y.z>` (the `v*` tags already pushed stay as history). The `staging` branch of the deploy repo is no longer bumped by CI.
- Build-time values are baked into the images, so a change needs a new image, not a restart: web `APP_ENV`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`; cms-admin `VITE_API_BASE_URL`, `VITE_TURNSTILE_SITE_KEY`.

## 4. Publish and the deploy repo contract

`publish-cms-api`, `publish-cms-admin` and `publish-web` in `ci.yml` call `.github/workflows/_publish.yml`. Each runs on a push to `main` (image built and guarded, nothing pushed) or on its app tag (full run), when `publish-gate` says so: the app is in the image set (`<app>_image`; on a tag, only the tag's app) and its app flow (`Checks` and `Build`) succeeded. A tag run also needs the `repo` job (audit, format, pins) green; a `main` push does not. The gate waits for every affected app flow, so on a `main` push with several apps a fast app's publish starts after the slowest flow finished (nothing is pushed there; ADR 0039). e2e is not a gate. Only a tag run pushes, tags and bumps.

Per platform: build and load, the non-root guard (`.github/scripts/image-user.sh`: numeric non-zero `USER`), for cms-api the backup tools guard (`.github/scripts/backup-tools.sh`: `pg_dump`, `pg_restore`, `psql` of the Dockerfile's `POSTGRES_MAJOR`, `age`, `rclone`, `pipefail`, and the backup script present and not writable by the runtime user), for cms-admin `.github/scripts/bundle-check.sh` (the bundle contains `VITE_API_BASE_URL`), then (tag run) push by digest; the manifest job merges the digests and applies the one tag `<app version>`. If `<image>:<app version>` already exists, the job skips tagging when its `org.opencontainers.image.revision` label equals this commit (a re-run) and fails otherwise: a release tag is never overwritten. Before any app job, `release-apps.sh` fails the run when the tag's version is not the `version` of `apps/<app>/package.json` at the tagged commit, or the commit is not on `origin/main`.

The deploy job (contract **verified earlier**; this repo's `_publish.yml` **not run**):

1. Checks out `vars.DEPLOYMENT_REPO` at branch `main` with `DEPLOYMENT_REPO_TOKEN`, without storing the token (`persist-credentials: false`; the token is sent only as a per-command header in the push step).
2. Opens `${DEPLOYMENT_CLUSTER_PATH}/<app>-sync-overlay.yaml` and fails if the file or a line `APP_IMAGE_TAG:` is missing.
3. Replaces the value on that line with `"<app version>"`; if nothing changes, it stops. For cms-api that one tag is used by both containers.
4. Commits `chore(main): bump <app> to <app version>` as `github-actions[bot]` and pushes **directly** to the branch; on a rejected push it rebases and retries, up to 3 attempts. It opens no pull request, so a deploy repo `main` that requires pull requests rejects the push (Q-OPS3: direct push, as built).
5. Only one bump runs at a time per app and environment (`concurrency: deploy-production-<app>`); runs of different apps go in parallel, and the push step's rebase and retry settles two apps landing together.

The deploy repo's GitOps tool then applies the commit. No image-automation controller may write the same tags: CI already writes them, and two writers would fight over the field.

| Variable                  | Read as                        | Meaning                                                                                    |
| ------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------ |
| `DEPLOYMENT_REPO`         | `vars.DEPLOYMENT_REPO`         | `owner/name` of the deploy repo (Q-OPS1)                                                   |
| `DEPLOYMENT_CLUSTER_PATH` | `vars.DEPLOYMENT_CLUSTER_PATH` | the directory in the deploy repo that holds this cluster's `<app>-sync-overlay.yaml` files |

Both can be repository variables or Environment variables on `production`; an Environment variable overrides a repository variable of the same name, so use Environment variables when the value differs per environment (usually `DEPLOYMENT_CLUSTER_PATH`). An empty `DEPLOYMENT_CLUSTER_PATH` fails the job with "DEPLOYMENT_CLUSTER_PATH is not set for this environment".

**Least privilege.** Workflow default `contents: read`; `packages: write` only on the image and manifest jobs; the deploy job has no `packages` access and uses only `DEPLOYMENT_REPO_TOKEN`. Every action is pinned to a full commit SHA with the tag as a comment; bump them deliberately (Dependabot for `github-actions` is recommended). The registry login uses the run's `GITHUB_TOKEN`.

## 5. GitHub setup, step by step

Do the steps in order. Paths are GitHub web UI paths in this repo (`Settings > ...`) unless a step says the deploy repo. Never put a real token, domain or secret value in a file in this repo.

**1. Repository prerequisites**

1. `Settings > Actions > General > Actions permissions`: allow Actions for this repo (all actions, or the SHA-pinned actions the workflows use).
2. Same page, `Workflow permissions`: `Read repository contents and packages permissions`. Do not tick `Allow GitHub Actions to create and approve pull requests`.

**2. Environments**

1. `Settings > Environments > New environment`: create `staging`, then `production` (exact names; `ci.yml` uses `production` for a push to `main` and for an app tag). The `staging` Environment and its `DEPLOYMENT_REPO_TOKEN` are no longer used by any workflow; delete them only on the owner's word.
2. On `production`, `Deployment branches and tags` > `Selected branches and tags`: pattern `main` (branch) and the tag patterns `cms-api@*`, `cms-admin@*` and `web@*`. This rule, not the workflow, stops any other ref from reading the Environment's variables and `DEPLOYMENT_REPO_TOKEN`.
3. Required reviewers are optional; v1 uses none on `production` (the gate is the protected `main` branch, the `*@*` tag ruleset below and the deployment rule above).

**3. Environment variables** (`Settings > Environments > production > Environment variables`):

| Variable                         | Required | Value                                                                                                                              | Read by                      |
| -------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `DEPLOYMENT_REPO`                | yes      | `<owner>/<deploy-repo>`                                                                                                            | deploy job                   |
| `DEPLOYMENT_CLUSTER_PATH`        | yes      | directory of the `<app>-sync-overlay.yaml` files (step 6)                                                                          | deploy job; fails when unset |
| `VITE_API_BASE_URL`              | yes      | full API base URL for cms-admin on the admin host: `https://admin.<domain>/api/v1`                                                 | cms-admin image build arg    |
| `VITE_TURNSTILE_SITE_KEY`        | yes      | same real Cloudflare Turnstile site key (public) as web, for the cms-admin forms; the build refuses a missing or multi-line value  | cms-admin image build arg    |
| `APP_ENV`                        | yes      | `production` (the image job refuses any other value in the `production` Environment); must equal `APP_ENV` in the web Secret       | web image build arg          |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | yes      | real Cloudflare Turnstile site key (public); the widget lists `<domain>` and `admin.<domain>`; the web Dockerfile fails without it | web image build arg          |

The build args are baked into public bundles, so they are variables, never secrets. A missing `VITE_API_BASE_URL`, `VITE_TURNSTILE_SITE_KEY` or `APP_ENV` fails the image job before the build starts; a missing `NEXT_PUBLIC_TURNSTILE_SITE_KEY` fails the web Docker build.

**4. Environment secret `DEPLOYMENT_REPO_TOKEN`**

1. A fine-grained personal access token or a GitHub App installation token: resource owner the owner of the deploy repo, `Only select repositories` (the deploy repo only), permission `Contents: Read and write` and nothing else, with an expiry (for example 90 days).
2. `Settings > Environments > production > Environment secrets`: name `DEPLOYMENT_REPO_TOKEN`. Never a repository secret.
3. Rotation: create the new token, replace the value, run one release run to confirm the push, then revoke the old token. An expired token shows as a failed push in the deploy job.

**5. Branch protection for `staging` and `main`** (`Settings > Branches`, one rule each; create the branches first):

1. Require a pull request before merging, with at least 1 approval.
2. Require status checks: only `Repo checks` for now; after the first green run, add the per-app names that run shows (`<app> / Checks`, `<app> / Build`).
3. Block force pushes and deletion.

**5b. Tag ruleset for `*@*`** (`Settings > Rules > Rulesets > New tag ruleset`): target pattern `*@*`; restrict creations to the repo owner (bypass list: the owner only), and enable `Restrict updates` and `Restrict deletions`. An app tag is then made only by the owner (through `scripts/release.sh tag`) and is never moved or removed. The old `v*` tags are history; a ruleset on them is optional.

**6. Deploy repo prerequisites** (in `<owner>/<deploy-repo>`):

1. The branch `main` exists (CI no longer bumps `staging`).
2. The directory named by `DEPLOYMENT_CLUSTER_PATH` holds `cms-api-sync-overlay.yaml`, `cms-admin-sync-overlay.yaml` and `web-sync-overlay.yaml` (the earlier setup's `frontend` overlay renamed), each with a line `APP_IMAGE_TAG: <value>`. The web Deployment points at `ghcr.io/hungnh1812dev/project-me/web`.
3. The cluster layout is the deploy repo's own business; this repo states the contract ([kubernetes.md](kubernetes.md)).

**7. GHCR packages.** After the first push, the packages `project-me/cms-api`, `project-me/cms-admin` and `project-me/web` appear under the owner's `Packages`. Keep them private (Q-OPS7); for each, `Package settings > Manage Actions access`: add this repo with `Write`. The cluster pulls with its own pull secret ([kubernetes.md](kubernetes.md) section 1). The old package of the earlier site is deleted only after the owner confirms.

**8. First-run proof** (**not run**; the manager records it under LG-0 item 3):

1. Push to `develop`. The `CI` run is green: `Repo checks`, each affected app's `Checks`; every `Build` and `publish <app>` job is skipped.
2. Push to `staging`. `Checks` and `Build` are green; no `publish` job builds an image.
3. Push to `main` (after the merge). `Checks`, `Build` and each `publish <app> / Image` (environment `production`) are green; GHCR gets no new tag and the deploy repo gets no commit.
4. Make the first release: `scripts/release.sh bump` on `develop`, then `scripts/release.sh tag` and `publish` on `main` ([release.md](release.md) section 3). The run is green, `docker buildx imagetools inspect ghcr.io/hungnh1812dev/project-me/<app>:<app version>` shows `linux/amd64` for each released app, and the deploy repo `main` has one bump commit per released app changing only `APP_IMAGE_TAG`.
5. On a node, `node -e "require('sharp')"` loads inside the cms-api image.
6. Return to step 5.2 (per-app checks) and step 7 (package access).

## 6. Adding an app

1. Add the package name to `packages` in `.github/scripts/affected.sh` (and to `app_checks_packages` when it uses `app-checks.yml`).
2. In `ci.yml`: the `changes` outputs (`<app>_affected`, `<app>_image`, `<app>_version`, `<app>_matrix`), the `<APP>_IMAGE` env line of the `target` step, the app job (`app-checks.yml` with `app: <app>`); on `publish-gate` its `needs` entry, the `<APP>_IMAGE` and `<APP>_RESULT` env lines and the `should_publish_<app>`, `<app>_matrix` and `<app>_version` outputs; and a `publish-<app>` job reading them. In the scripts: the app in `APPS` of `publish-gate.sh`; its `<APP>_IMAGE` default, `matrix_for` line and `echo` line in `pipeline-target.sh`; its case in `build-args.sh` (an unknown app fails the image job).
3. Add the app's tag pattern `<app>@[0-9]+.[0-9]+.[0-9]+` to `on.push.tags` in `ci.yml`, its name to `apps` in `release-apps.sh` and the `production` Environment tag pattern `<app>@*` (section 5 step 2).
4. Add the Dockerfile with `ARG NODE_IMAGE` and `ARG TURBO_VERSION`; `pins-check.sh` picks it up.

## 7. What stays in this pipeline

Never removed by a CI change: SHA-pinned actions; the tag guards of `release-apps.sh` (tag version equals the app's `package.json` version, commit on `origin/main`) and the never-overwrite check of `_publish.yml`; the `repo` job (pins check, `format:check`, and the audit on a tag run, which gates publish through `publish-gate`); unit tests in every app flow; cms-api integration tests on every cms-api tag and the three `--check` generators; publish gated on the app flow, not on e2e; `persist-credentials: false` with the header-only token on the deploy push; `packages: write` only on the image and manifest jobs; the `pull_request` trigger commented out.

## 8. Carried over from the earlier deployment

| Part                                                                  | Verdict | Where it lives now                                                                                                                                    |
| --------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `changes` job, `affected.sh` routing, zero or unknown base = all apps | carried | `ci.yml`, `affected.sh` (`@abyss/` scope, `app-checks.yml` routing; `apps/e2e` and `scripts/` affect no app)                                          |
| Branch targets: develop checks only, staging and main publish         | changed | `pipeline-target.sh` depth table (section 1); only an app tag publishes                                                                               |
| Release trigger: repo tag `v<x.y.z>`, release set by version diff     | changed | one app tag `<app>@<x.y.z>` per app, no change detection (D29, section 1); `release-apps.sh`                                                          |
| Image prefix and tags `<branch>-<sha7>`, `<branch>`                   | changed | image prefix kept; tags are `<app version>` only (section 3)                                                                                          |
| Image, manifest, deploy flow of `_publish.yml`                        | carried | `_publish.yml` (adds `TURBO_VERSION`, the web `NEXT_PUBLIC_TURNSTILE_SITE_KEY` build arg, required `VITE_API_BASE_URL` and `VITE_TURNSTILE_SITE_KEY`) |
| Deploy contract (repo and path variables, token secret, overlay tag)  | carried | `_publish.yml` deploy job (adds `persist-credentials: false`, token only as a per-command header)                                                     |
| Per-app flow files with a nested `publish` job                        | adapted | shared `app-checks.yml` plus `publish-<app>` jobs in `ci.yml`, gated on the app flow result                                                           |
| `build` job inside the GitHub Environment                             | changed | read-only jobs run without an Environment; only the publish jobs read Environment values                                                              |
| Optional `VITE_API_URL` with a relative fallback                      | changed | cms-admin requires the full `VITE_API_BASE_URL`; the Dockerfile refuses to build without it                                                           |
| Actions referenced by tag                                             | changed | every action pinned to a full commit SHA                                                                                                              |
| Tooling self-test of the old repo                                     | dropped | belongs to another repo                                                                                                                               |

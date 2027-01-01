# Run the checks locally

The checks CI runs ([ci-cd.md](../deployments/ci-cd.md)), on your machine. Needs Node >= 24, pnpm 11 and Docker (running) for the integration tests and the smoke stack. Running the apps themselves: [local-run.md](local-run.md).

## CI checks

```sh
pnpm install --frozen-lockfile
pnpm turbo run typecheck lint --filter=@abyss/<cms-api|cms-admin|web>
pnpm --filter @abyss/cms-api test:unit                # cms-admin and web: test
pnpm --filter @abyss/cms-api test:integration         # Docker must be running
pnpm --filter @abyss/cms-api content:generate -- --check
pnpm --filter @abyss/cms-api graphql:print-schema -- --check
pnpm --filter @abyss/cms-api contract:print -- --check
bash apps/cms-api/backup/nightly-backup.test.sh
pnpm turbo run build --filter=@abyss/<app>
pnpm format:check
bash .github/scripts/affected.test.sh
bash .github/scripts/pins-check.sh
bash .github/scripts/pins-check.test.sh
bash .github/scripts/build-args.test.sh
bash .github/scripts/publish-gate.test.sh
bash .github/scripts/pipeline-target.test.sh
bash .github/scripts/release-apps.test.sh
```

CI does not run the `.github/scripts/*.test.sh` lines; they test the CI scripts, so run them after changing one.

`content:generate --check` exits non-zero when the content type schemas changed without a committed migration: run `pnpm --filter @abyss/cms-api content:generate` and commit the result.

## Before a release

CI runs the dependency audit on pushes to `develop` and `main` and on app tags, not on `staging`. Run it before a release too ([release.md](../deployments/release.md) section 3, step 1).

```sh
pnpm audit --prod --audit-level high
```

## e2e (local only)

GitHub CI never runs Playwright. Before pushing to `staging` or `main`, run the suite against the local smoke stack:

```sh
pnpm --filter @abyss/e2e browsers:install     # first time only
SMOKE_E2E=1 pnpm smoke                        # build the stack, run the checks and the suite, tear down
SMOKE_KEEP=1 SMOKE_E2E=1 pnpm smoke           # keep the stack running
pnpm e2e:spec <spec> [-g <name>]              # one spec against a kept stack
```

Details: [apps/e2e/README.md](../../apps/e2e/README.md).

## Image guards

The publish job's guards, against an image you built:

```sh
docker build -f apps/cms-admin/Dockerfile --build-arg VITE_API_BASE_URL=https://domain.com/api/v1 \
  --build-arg VITE_TURNSTILE_SITE_KEY=<site key> -t cms-admin:ci .
bash .github/scripts/image-user.sh cms-admin:ci
bash .github/scripts/bundle-check.sh cms-admin:ci https://domain.com/api/v1
docker build -f apps/cms-api/Dockerfile -t cms-api:ci .
bash .github/scripts/image-user.sh cms-api:ci
bash .github/scripts/backup-tools.sh cms-api:ci
```

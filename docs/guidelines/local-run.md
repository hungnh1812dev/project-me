# Local run guide

How to run the stack on your machine: install, the three apps in dev mode, a local database, and the smoke stack. The checks CI runs: [run-checks-locally.md](run-checks-locally.md). Production deployment: [docs/deployments/](../deployments/devops-runbook.md).

## Quick start

Needs Docker (running), Node >= 24 and pnpm 11. Use a Chromium-based browser: it resolves `*.localhost` names to your machine.

```
pnpm install
pnpm demo
pnpm dev:stack:stop     # when you are done
```

The dev stack and `pnpm demo` run with `REVIEWER_FEATURE_ENABLED` `true`, so the reviewer flow works from the cms-admin Reviewer page; production runs with `false`. Web has no reviewer button and no `/status` switch.

The stack runs Postgres 17. A dev-stack volume created on Postgres 16 does not start on 17: run `pnpm dev:stack:stop` once, which stops the stack and removes its containers and volumes, then start again. The data is demo data.

`pnpm demo` starts Postgres and Mailpit in containers and cms-api, cms-admin and web in dev mode on your machine, applies the migrations, turns reviewer access on, and publishes sample CV content (a made-up person with `example.com` addresses and `555` phone numbers, built from the web mocks by `scripts/smoke/SeedContent.mjs`, the same bodies the smoke stack seeds). It ends by printing the web, admin and Mailpit addresses. Open the web and sign in (needs internet for the Turnstile widget).

The generated values (ports, secrets) live in the git-ignored `.localEnv.agent`, created on the first run; change a port there if the run reports it taken. The test account logins (`STACK_OWNER_*`, `STACK_2FA_*`, `STACK_READER_*`, `STACK_READER_2FA_*`, `STACK_EDITOR_*`, email and password) are generated once and kept there too; every dev and smoke start seeds its accounts with them, so the same logins work on whichever stack runs (ADR 0020). The dev stack creates its owner (`STACK_OWNER_*`) through the setup route with the shared test token of `scripts/stack/cms-api.env`; a local cms-api without the dev stack needs its own owner setup (section 3, "Create the one owner account"). The web server's API token (`STACK_APP_API_TOKEN`, read-only, created by the reader account) is minted by `pnpm dev:stack` and `pnpm smoke` after the accounts are seeded and stored there too; to create it the script gives the `guest` role `api_tokens: create` for a moment and takes it back straight away (also on failure). It is reused while it still works, and the start fails if a read with it of any owner-only field (`cvProfile`, `pageCvB`, `pageCvBList`) does not fail as an unknown field. Nothing outside these two scripts grants it.

Requirements: Node >= 24, pnpm 11, Docker (database, smoke stack, cms-api integration tests).

```
pnpm install
```

## 1. Choose how to run

| Goal                                          | Use                                                 |
| --------------------------------------------- | --------------------------------------------------- |
| See the web and the sign-in flow at once      | Quick start (`pnpm demo`)                           |
| Run the apps in dev mode on a throwaway stack | `pnpm dev:stack` (no reviewer switch, no sample CV) |
| Work on one app with hot reload               | Section 2 to 5 (dev servers + a local Postgres)     |
| See the whole thing behind Traefik, like prod | Section 6 (smoke stack, needs only Docker)          |
| Run the browser tests                         | `SMOKE_E2E=1 pnpm smoke` (section 6)                |

## 2. Local database

cms-api needs PostgreSQL 17. Any instance works; the quickest is a throwaway container (values below are examples; pick your own password):

```
docker run -d --name abyss-dev-db -p 5432:5432 \
  -e POSTGRES_DB=abyss -e POSTGRES_USER=abyss -e POSTGRES_PASSWORD=<password> \
  postgres:17-alpine
```

Remove it with `docker rm -f abyss-dev-db` (data is lost with the container).

## 3. cms-api (port 3000)

cms-api reads `process.env` only. **It does not load a `.env` file itself** (`apps/cms-api/prisma.config.ts` says the same for the Prisma CLI), so export the values into the shell that runs it.

Shortcut for development: `start:dev` is the standard NestJS CLI watch (`nest start --watch`, configured in `apps/cms-api/nest-cli.json`); it loads `apps/cms-api/.env.local` through Node (`--env-file-if-exists`) and restarts on every change. Variables already set in the shell win over the file. Only `start:dev` and `start:debug` (the same watch with the Node inspector) do this; `db:migrate`, the CLIs (`owner:reset-2fa`, ...), `start` and production read the shell env only.

```
cp apps/cms-api/.env.example apps/cms-api/.env.local    # edit the values
pnpm start:cms-api:dev      # or pnpm start:dev for cms-api + admin + web (needs the local Postgres)
```

Without `.env.local` it still starts and stops on the config check, listing the failing keys.

The manual way (shell env, no watch):

```
cd apps/cms-api
cp .env.example .env        # edit: DB_PASSWORD and the three secrets below
set -a; . ./.env; set +a    # export every key into this shell
openssl rand -base64 48     # run three times: JWT_ACCESS_SECRET, OTP_PEPPER, TOTP_ENC_KEY
pnpm turbo run build --filter=@abyss/cms-api   # builds its workspace packages and the Prisma client first
pnpm db:migrate             # Prisma migrations + system role seed
pnpm content:migrate        # content-type tables from content/migrations
pnpm start:prod             # node dist/main; http://localhost:3000/api/v1, health: http://localhost:3000/health (in-cluster-only `/health/live` and `/health/ready` also answer here, direct)
```

(`pnpm deploy:migrate` runs the two migrate steps in order.) After a code change, `pnpm build` again, then `pnpm start:prod`. Create the one owner account once, through the setup page: export `OWNER_SETUP_TOKEN` (at least 32 bytes in production, any non-empty value in development; `openssl rand -base64 32`) before `pnpm start:prod`, run the admin (`pnpm --filter @abyss/cms-admin dev`), open `http://admin.domain.localhost:5173/setup`, enter the token and the owner details, then sign in on the login page. A local cms-api outside the dev stack takes the token from `apps/cms-api/.env.local`. The page closes itself once an owner exists; unset the token afterwards. A second owner is refused.

Required keys, from `apps/cms-api/.env.example` (the file documents every key; the app refuses to start on a bad value and lists the failing keys, never the values):

| Key                                                | Local value                                                                   |
| -------------------------------------------------- | ----------------------------------------------------------------------------- |
| `DB_HOST`, `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD` | the container from section 2 (`DB_PORT` defaults to 5432)                     |
| `JWT_ACCESS_SECRET`, `OTP_PEPPER`, `TOTP_ENC_KEY`  | any random strings; each at least 32 bytes in production                      |
| `ADMIN_ORIGIN`                                     | `http://admin.domain.localhost:5173` (CORS origin; matches the admin dev URL) |
| `WEB_ORIGIN`                                       | `http://domain.localhost:5174`                                                |
| `MAIL_PROVIDER`                                    | `console` (OTP codes appear in the cms-api log)                               |
| `MEDIA_PROVIDER`                                   | `local` (files in `.dev-stack/media`, served by cms-api; clear: see below)    |

With `local`, also set `MEDIA_LOCAL_DIR` (an absolute directory) and `MEDIA_LOCAL_PUBLIC_URL` (the `/api/v1/media-files` URL of cms-api). `pnpm dev:stack` sets both: files go to `.dev-stack/media` and `pnpm dev:stack:stop` removes them; to clear them while the stack runs, delete that directory.

Every other key is optional locally. `apps/cms-api/.env.example` is the list: it names each key, says when it applies and what the default is. A spec (`config/EnvExample.contract.spec.ts`) fails when that file and the config schema drift apart. Do not set the `*_RATE_LIMIT_*` keys; they are for the smoke stack.

Direct calls to cms-api (`curl`, scripts) on login, 2FA verify and email challenge, owner setup, password request-otp and reset and reviewer sessions need the human check (D25): send `turnstileToken` in the JSON body. A stack that runs Cloudflare's always-pass test secret (`pnpm dev:stack`, the smoke stack) accepts the published dummy token `XXXX.DUMMY.TOKEN.XXXX`; without a token the route answers `400 HUMAN_CHECK_FAILED`. A cms-api with no `TURNSTILE_SECRET_KEY` answers `503 HUMAN_CHECK_UNAVAILABLE` on those routes.

Tests: `pnpm --filter @abyss/cms-api test:unit`, and `test:integration` (Testcontainers; Docker must be running).

## 4. cms-admin (port 5173)

```
cp apps/cms-admin/.env.example apps/cms-admin/.env.local
pnpm turbo run build --filter=@abyss/cms-admin^...   # first time and after a package change
pnpm --filter @abyss/cms-admin dev
```

Open `http://admin.domain.localhost:5173` (Chromium resolves `*.localhost` to loopback), so the origin matches cms-api `ADMIN_ORIGIN`.

| Key                       | Meaning                                                                                                                                                                                                               |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_TURNSTILE_SITE_KEY` | public Turnstile site key (required, same as web's; Cloudflare publishes test keys). Bundled at build                                                                                                                 |
| `VITE_API_BASE_URL`       | cms-api base on the admin origin: `https://admin.<domain>/api/v1` in production; in dev `/api/v1` with `DEV_API_PROXY_TARGET=http://localhost:3000`, or the absolute `http://localhost:3000/api/v1`. Bundled at build |
| `DEV_SERVER_PORT`         | dev only, default 5173                                                                                                                                                                                                |
| `DEV_API_PROXY_TARGET`    | dev only, `http://localhost:3000`; the dev server forwards `/api` to it; empty = no proxy                                                                                                                             |

## 5. web (port 5174)

```
cp apps/web/.env.example apps/web/.env.local
pnpm turbo run build --filter=@abyss/web^...   # first time and after a package change
pnpm --filter @abyss/web dev
```

Open `http://domain.localhost:5174`. The browser calls only web's own routes; the Node server reaches cms-api through `APP_API_URL`. Page text and CV data come from cms-api; with no token or no reachable API, outside production, web shows built-in mock content (WEB-5), so web runs alone.

| Key                                    | Kind                | Meaning                                                                                             |
| -------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`       | browser, build time | public site key (required); only cms-api holds the secret. Cloudflare publishes test keys           |
| `APP_API_URL`                          | server, runtime     | cms-api as the Next server reaches it: `http://localhost:3000/api/v1`                               |
| `APP_API_TOKEN`                        | server, runtime     | cms-api API token for page content (required in production; optional here)                          |
| `WEB_ORIGIN`                           | server, runtime     | exact origin of the site (required), `http://domain.localhost:5174` in dev                          |
| `WEB_SESSION_SECRET`                   | server, runtime     | session cookie key (required; 32+ bytes in production)                                              |
| `TRUST_PROXY_HOPS`, `CLIENT_IP_HEADER` | server, runtime     | visitor IP source, see `apps/web/.env.example`                                                      |
| `WEB_REVALIDATE_SECONDS`               | server, runtime     | optional override of every call's cache (default 180 s); `0` in dev                                 |
| `APP_ENV`                              | server, build + run | `development`, `staging` or `production`; required, equal at build and run; mocks off in production |
| `WEB_PORT`                             | server, runtime     | port of `pnpm start` (production server), default 8080                                              |
| `DEV_SERVER_PORT`                      | dev only            | read from the shell, not `.env.local`; default 5174                                                 |

`NEXT_PUBLIC_*` values are baked into the browser bundle: never put a secret in them. Web holds its secrets (`WEB_SESSION_SECRET`, `APP_API_TOKEN`, `WEB_BFF_PROOF_SECRET`) as server-only env; admin has none; the Turnstile secret lives only in cms-api.

## 6. Smoke stack (everything behind Traefik, Docker only)

`docker-compose.smoke.yml` builds and starts Postgres, Mailpit (catches OTP mail), the cms-api init container (`deploy:migrate`), cms-api, web, cms-admin and Traefik, with the same routing as production. It is for local testing only; CI does not use it. Static cms-api settings are in `scripts/stack/cms-api.env`; per-run secrets are generated by `scripts/smoke.sh`, so you do not provide any; only the account logins (`STACK_*`) are read from `.localEnv.agent` and reused. The checks live in `scripts/smoke/<group>.sh` (one `check_<group>()` function each); `smoke.sh` keeps the stack lifecycle, the assert helpers and the call order. The `content` group publishes the site-shell, sign-in, status and CV content from the web mocks (`scripts/smoke/SeedContent.mjs`, the same text as `WEB_COPY` in the e2e suite), because the smoke web runs with `APP_ENV=staging` and shows no mock text; it signs in as the owner once.

```
pnpm smoke                    # build, start, check routing/auth/mail/headers, tear down
SMOKE_KEEP=1 pnpm smoke       # keep it running for browser checks
SMOKE_E2E=1 pnpm smoke        # also run the Playwright suite
pnpm --filter @abyss/e2e browsers:install    # first time only
docker compose -p abyss-smoke down -v        # stop a kept stack
```

URLs with a kept stack: `http://domain.localhost:8080` (web; `/api/v1` there is its BFF) and `http://admin.domain.localhost:8080` (admin; `/api` and `/health` go to cms-api). Other switches (`SMOKE_DOMAIN`, `SMOKE_HTTP_PORT`, `SMOKE_TIMEOUT_SECONDS`, `SMOKE_NO_BUILD`, `SMOKE_WEB_PRODUCTION`) are listed at the top of `scripts/smoke.sh`. Run one e2e spec against a kept stack with `pnpm e2e:spec <spec> [-g <name>]`; the e2e keys are in `apps/e2e/.env.example`, and `pnpm smoke` sets them for you.

## 7. Everyday commands

| Task          | Command                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------- |
| build / types | `pnpm build`, `pnpm typecheck`                                                                              |
| lint          | `pnpm lint`                                                                                                 |
| unit tests    | `pnpm test` (all but e2e; cms-api's includes its integration tests, so Docker), `pnpm --filter <name> test` |
| format        | `pnpm exec prettier --write <files>`, `pnpm format:check`                                                   |

## 8. Never commit real values

Only the `.env.example` files are committed, with names and descriptions. `.env`, `.env.local` and any real value stay local.

# @abyss/e2e

Playwright end-to-end tests that run against a running Abyss stack (Chromium).
This is not part of `pnpm test`: root `test` filters it out, because it needs a stack.

## Run against the smoke stack

```bash
pnpm --filter @abyss/e2e browsers:install   # once: Chromium into node_modules
SMOKE_E2E=1 pnpm smoke
```

`scripts/smoke.sh` builds the production images, runs `db:migrate`, and
creates the owner through `POST /setup/owner`, then runs `pnpm --filter @abyss/e2e test` with the `E2E_*`
values below. It sets them from the stack, including the generated owner
password and the Mailpit URL (`mail.<SMOKE_DOMAIN>`, the SMTP sink the stack
sends OTP emails to). Then it tears the stack down.

The web session spec signs in with two seeded read-only (`guest` role)
accounts, `e2e-reader@` and `e2e-reader-2fa@<SMOKE_DOMAIN>` (the second has
email 2FA on), passed as `E2E_READER_*` and `E2E_READER_2FA_*`.

The 2FA spec uses its own account (`e2e-2fa@<SMOKE_DOMAIN>`, seeded by
`scripts/smoke.sh` as an active admin with a generated password), because
the owner already spends 4 of the 5 logins per email per 15 minutes (smoke +
owner specs). It reads the setup key from the dialog and computes codes with
`otplib`; since cms-api rejects a reused time step, it waits for the next
30 s step between codes, so it runs for up to about a minute.

## Parallel runs

A spec is one of three kinds (ADR 0034 decision 1; pick by the rules there):
parallel (no tag), a shared-state group (`@group-<name>`) or `@serial`. Put the
tag in the spec's tag option.

Playwright projects (`E2e.constants.ts`: `E2E_PROJECTS`, `SPEC_GROUPS`):

- `parallel`: every spec with neither `@serial` nor a group tag; spec files run
  side by side (the tests of one file keep their order on one worker).
- `group-<name>`: one project per entry of `SPEC_GROUPS`, built from the registry;
  it runs the specs tagged `@group-<name>` with the `workers` of the entry (1:
  one at a time), side by side with the other groups and `parallel`.
- `serial`: only specs tagged `@serial`, one at a time, after `parallel` and every
  group project.

A new group is one entry in `SPEC_GROUPS` (key: kebab-case name, value
`{ workers: 1 }`, a doc comment naming the shared state) plus the tag on its
specs (at least 2 files); `SpecTags.contract.test.ts` rejects an unknown group
tag, two group tags, a group tag next to `@serial`, or a spec that names a
credential-changing `API_PATHS.AUTH` route (2FA, password reset, request-otp) without `@serial`.

A spec in `parallel` creates its own data with a per-run unique name or email
(`RUN_ID`, `randomUUID()`), finds it by that name and never asserts a global
count (ADR 0033 decision 3). Every group and `@serial` spec restores what it
changed before it ends.

`E2E_WORKERS` (a positive integer) sets the workers of the `parallel` project;
unset, a run uses one worker, as before. `pnpm e2e:spec` sets it and runs the
projects as passes (worker tiers: `scripts/e2e-spec.sh`), each with its own
report (ADR 0033 decision 5).

### Trial record (EP-7, 2026-12-15, kept full stack, 633 tests)

Green run on a fresh kept stack at HEAD 699fffe4 (after the smoke read and purge rate-limit
overrides): 633 tests, 6 workers, 609 passed, 24 skipped, 0 failed, 0 flaky, no 429 from the
BFF or purge limits. Earlier runs of the trial (pass 1 =
`parallel` + groups, pass 2 = `serial`; `docker stats --no-stream` taken during the pass,
cms-api / web / db):

| Workers   | Pass 1  | Pass 2  | Total    | Passed / flaky / failed | Stack sample, pass 1                       | Stack sample, pass 2                      |
| --------- | ------- | ------- | -------- | ----------------------- | ------------------------------------------ | ----------------------------------------- |
| 6 (green) | 6.5 min | 4.6 min | 11.1 min | 558+51 / 0 / 0          | not sampled                                | not sampled                               |
| 6 (tier)  | 6.5 min | 4.2 min | 10.7 min | 549+28 / 0 / 2+2        | 4.6% 273 MiB / 0.04% 189 MiB / 5.4% 54 MiB | 14.9% 269 MiB / 12% 165 MiB / 2.4% 44 MiB |
| 4         | 7.5 min | 4.2 min | 11.7 min | 536+49 / 0 / 3+1        | 33.8% 241 MiB / 2.4% 110 MiB / 2.3% 58 MiB | 1.8% 190 MiB / 3% 184 MiB / 0.8% 54 MiB   |

No container restart, OOM or request timeout of the stack at 6 workers; 4 workers are
only about one minute slower. Spec files over 30 s (`reportSlowTests`, threshold
`SLOW_SPEC_THRESHOLD_MS`, 4 workers): SchemaBuilder 4.3 min, ContentPresence 1.5 min,
DocumentLifecycle 41.5 s, UserMenu 41.2 s, ApiTokens 38.1 s, BackupsCard 36.8 s,
ContentSingleType 35 s, AdminToastWalk 32 s, SideMenu 31.3 s, AdminCardScreens 30.4 s;
serial pass: TwoFactor 1.3 min, WebSession 1.1 min. `SchemaBuilder` is the longest single
file of the parallel pass.

Limits a kept stack keeps counting (a repeat run inside the window fails on them, not on
the specs): media upload 60 per hour per owner (a full run uses about 24); audit-log purge
5 tries per actor and 10 per address in 10 minutes; the web BFF per-address rate limit
(`BFF_RATE_LIMITED`, 429 on `/api/v1/cv`, `/session`, `/health`) trips the `published-cv`
group at both 6 and 4 workers.

Groups after the trial: `reviewer-role`, `published-cv` (now also the owner-avatar specs),
`media-library`, `site-header` (`SiteHeaderNav`, `MobileNavDrawer`, `SiteRichtextFields`,
`SiteTheme`). Moved to `@serial`: `AuditLogs` (turns TOTP on for the owner),
`ContentListPaging` (page 2 of the shared list moves), `ContentForm` (last resort: its
draft save races under parallel load).

Members (spec files, `.e2e.spec.ts` omitted):

- `@serial` (10): AuditLogs, ContentForm, ContentListPaging, PasswordReset, RememberModes,
  SchemaDestructiveSave, SchemaOpenReopen, SensitiveFieldDefault, TwoFactor, WebSession.
- `@group-media-library`: MediaAttach, MediaLibrary, MediaLibraryEdges, MediaLibraryState.
- `@group-published-cv`: AccountAvatar, AvatarAcrossApps, CvB, CvPage, CvPrint, CvPrivateLink,
  DocumentLifecycle, SiteFooterFloating, WebAccountMenu.
- `@group-reviewer-role`: ReviewerActivityLog, ReviewerApiLock, ReviewerConsole,
  SensitiveFieldDefaultEditor.
- `@group-site-header`: MobileNavDrawer, SiteHeaderNav, SiteRichtextFields, SiteTheme.

Rerun of the group and serial specs on the kept stack (2026-12-15, 4 workers, 226 tests;
pass 1 3.1 min, pass 2 4.9 min; not the 6-worker green run). `docker stats --no-stream`
mid-pass (cms-api / web / postgres, CPU and memory):

- pass 1: 16% 281 MiB / 11% 279 MiB / 1% 63 MiB
- pass 2: 3% 169 MiB / 5% 157 MiB / 3% 51 MiB

The 15 slowest spec files of that rerun by summed test time: AuditLogs 189 s, WebSession
131 s, TwoFactor 90 s, CvB 83 s, CvPrint 66 s, DocumentLifecycle 29 s, WebAccountMenu 24 s,
MediaLibraryState 22 s, MediaAttach 17 s, ContentForm 16 s, ReviewerConsole 16 s,
PasswordReset 13 s, CvPrivateLink 13 s, AccountAvatar 11 s, AvatarAcrossApps 9 s.

`PasswordReset.e2e.spec.ts` changes the owner password (and puts it back at the
end), so it is `@serial`. Codes are read from Mailpit's API through a browser
tab (Chromium resolves `*.localhost` itself). Its restore step uses the request-otp
route (5 per email per hour): a third run within the hour can get 429 and leave the
owner password changed, so the owner login fails (401) until the stack is restarted.

## Run single specs against a kept stack

A full smoke run rebuilds every image. To iterate on a few specs, keep the
stack once and run specs against it:

```sh
SMOKE_KEEP=1 SMOKE_E2E=1 pnpm smoke             # once: build, seed, full suite
pnpm e2e:spec tests/ReviewerSession.e2e.spec.ts            # seconds, no rebuild
pnpm e2e:spec tests/ReviewerSession.e2e.spec.ts -g "starts" # one test
docker compose -p abyss-smoke down -v           # when done
```

### Smoke set

Specs tagged `@smoke` run at every phase checkpoint, with the specs the phase adds or
changes and the planner's focus specs. The full suite runs once at the end of a feature.

```sh
pnpm e2e:spec --grep @smoke
```

### Only the specs a change can affect

`pnpm e2e:affected [--base <git ref>] [--list]` picks the specs from the files changed since
the base (default: merge-base of `HEAD` and `develop`) plus the working tree, runs
`graphify update .`, walks the code graph from the changed files and maps what it finds to
specs by flow and tag. It prints a short summary, then runs the specs through
`pnpm e2e:spec` (same stack choice, `E2E_STACK=dev` works). `--list` prints the specs
(relative to `apps/e2e`) and runs nothing. No graph: every spec of each touched app. Only
non-runtime files: `scope empty`, nothing runs. No change at all: the full suite. `pnpm e2e`
stays the full suite. Rules: `docs/flows/affected-e2e/`.

`SMOKE_KEEP=1` writes the generated `E2E_*` values to `.smoke/e2e-vars.sh`
(gitignored, mode 600); `pnpm e2e:spec` reads it and checks the stack still
answers. The kept stack keeps its data and rate-limit counters between runs.
`SMOKE_NO_BUILD=1` reuses the last built images when only tests changed.

## Run single specs against the dev stack (tier 2)

No image build: `pnpm dev:stack` starts Postgres and Mailpit from ready images
(`docker-compose.dev.yml`, compose project `abyss-dev`) and runs cms-api,
cms-admin and web in dev mode on the host. It migrates, seeds the owner and the
e2e accounts (same helpers as the smoke stack) and writes `.dev-stack/e2e-vars.sh`.
Start-up is about 25-35 s.

```sh
pnpm dev:stack                                       # once
E2E_STACK=dev pnpm e2e:spec tests/AdminAuth.e2e.spec.ts # seconds
pnpm dev:stack:stop                                  # apps stopped, containers and volumes removed
```

- `E2E_STACK=dev|smoke` picks the stack; without it the one whose vars file
  exists is used, and with both present `e2e:spec` asks for `E2E_STACK`.
- Env comes only from the git-ignored `.localEnv.agent` (created with generated
  dev-only values; key names in [`.env.example`](.env.example)). Logs: `.dev-stack/*.log`.
- The account logins (owner, 2FA, reader, reader 2FA) are the `STACK_*` keys of
  `.localEnv.agent`, passed to the specs through the stack's vars file; every stack
  start seeds them. A spec that changes a stored account puts it back before it
  ends (`PasswordReset` the owner's password, `TwoFactor` the 2FA account's
  password and two-factor sign-in off), so a kept stack's logins stay valid.
  Accounts a spec invites for itself live in that stack's database only, with
  passwords derived from the owner password.
- Admin `http://admin.domain.localhost:5173`, web `http://domain.localhost:5174`
  (`/api` proxied to cms-api on 3100), Mailpit `http://mail.domain.localhost:8125`.
  It never touches `abyss-smoke` and can run next to it.
- Tier 3 only: CORS/cookie flags, headers and Traefik routing differ from
  production here; use the smoke stack for those.

## Run against the CI stack

e2e runs locally only; CI does not run it.

## Run against another stack

Set the keys from [`.env.example`](.env.example) in the shell, then
`pnpm --filter @abyss/e2e test` (or `pnpm e2e` at the root).
`src/E2e.env.ts` is the only reader of `process.env`. `pnpm --filter @abyss/e2e
test:unit` checks (no stack needed) that `.env.example`, `E2E_VARS` in
`scripts/lib/stack-seed.sh` and `E2e.env.ts` list the same `E2E_*` names, and
that every file name under `src/` and `tests/` follows the naming rule.

## Module rules

- `src/Apps.contract.ts` is the only file that imports from an app's `src`
  (copy, routes, constants); specs import those names from it. Lint enforces it.
- `src/SmokeDatabase.client.ts` is the only file that runs `docker exec` / SQL (smoke
  database from `E2E_DB_*`); it refuses an API host that does not end in
  `.localhost`.

## Secure cookies over http://\*.localhost

The refresh cookie is `__Secure-abyss_rt` (`Secure`, `HttpOnly`,
`SameSite=Strict`, `Path=/api/v1/auth`). Chromium treats `localhost` and
`*.localhost` as secure contexts, so it stores and sends `Secure` /
`__Secure-` cookies over plain http there. It also resolves `*.localhost` to
loopback without a hosts entry. The smoke stack (`admin.domain.localhost:8080` ->
`domain.localhost:8080`) therefore works with production cookie attributes
unchanged. `admin.domain.localhost` and `domain.localhost` share the site
`domain.localhost`, so `SameSite=Strict` still sends the cookie on the admin's
XHR to the API. On any other plain-http host, the browser drops the cookie.

## Browsers

`PLAYWRIGHT_BROWSERS_PATH=0` is set in the scripts, so browsers install under
`node_modules` (no global cache).

## Tests

| Spec                                | Flow                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/AccessAdmin.e2e.spec.ts`     | Accounts and roles admin: invite dialog validation and role list, duplicate email, invitation email (Mailpit) to set-password, disable then sign-in refused, role matrix toggle / discard / save / reload, field picker, conditions errors, admin read-only own role and rank-limited actions. One owner login for the owner block. |
| `tests/AdminAuth.e2e.spec.ts`       | Owner signs in; cookie attributes; no token in JS storage; reload keeps the session (silent refresh); sign out; reload shows login                                                                                                                                                                                                  |
| `tests/AdminTabs.e2e.spec.ts`       | Two tabs in one context reload at once (racing silent refreshes): both stay signed in, every refresh is 200, later refreshes still work                                                                                                                                                                                             |
| `tests/PasswordReset.e2e.spec.ts`   | Owner resets the password with an emailed code (Mailpit), signs in with it, then puts the old password back                                                                                                                                                                                                                         |
| `tests/TwoFactor.e2e.spec.ts`       | 2FA account: TOTP setup from the manual key, login through the challenge dialog, TOTP off, email codes on (warning shown), login with the emailed code, change password ends the session                                                                                                                                            |
| `tests/ApiTokens.e2e.spec.ts`       | API tokens page: list columns, create form validation, raw token shown once then only its prefix, edit sends only changes, revoke, raw token refused on `/api-tokens`, list never returns it, admin sees own tokens only                                                                                                            |
| `tests/ContentForm.e2e.spec.ts`     | Dynamic document form on `page-cv-a`: every field type, validation, create and edit draft, richtext toolbar and keyboard, component reorder keeps uids, masked fields read-only, server 400 / 409 / load failure, console clean                                                                                                     |
| `tests/ContentConflict.e2e.spec.ts` | Conflict merge modal: keep mine, per-item cases, concurrent save refreshes the diff, keyboard and closing, masked fields never shown or sent                                                                                                                                                                                        |
| `tests/ContentPresence.e2e.spec.ts` | Presence banner (D16): one empty beat per period, two sessions see each other, leaving stops the beats, new document sends none                                                                                                                                                                                                     |
| `tests/ContentBulk.e2e.spec.ts`     | Collection list and bulk actions on `page-cv-a`: import (invalid, partial, all-or-nothing), select 5 then publish, unpublish failures, stale list conflict, delete asks first, focus return, role without content permissions                                                                                                       |
| `tests/MediaLibrary.e2e.spec.ts`    | Media library: upload, unsupported type, alt text limit and save, in-use delete message, delete                                                                                                                                                                                                                                     |
| `tests/MediaAttach.e2e.spec.ts`     | Media field in a document: pick, replace, remove, attached file cannot be deleted, upload in the field attaches (POST stubbed)                                                                                                                                                                                                      |
| `tests/ReviewerSession.e2e.spec.ts` | Reviewer access: web dialog, Turnstile states, memory-only token, published-only reads and refused writes, one session per connection, owner log and switch-off                                                                                                                                                                     |
| `tests/WebSession.e2e.spec.ts`      | Web sign-in: dialog validation, generic wrong-password message, reader session shared with the admin, owner refused, email-code step. Self-contained: own seeded accounts, no state from other specs                                                                                                                                |
| `tests/EdgeRouting.e2e.spec.ts`     | SPEC §12-2 and §12-17 through Traefik: login with a trailing slash is never redirected, `/auth/register` is 404                                                                                                                                                                                                                     |

Every SPEC §12 criterion and the test that proves it:
[`docs/modules/success-criteria.md`](../../docs/modules/success-criteria.md).
In CI (`CI` set) the config adds the `github` reporter and retries once.

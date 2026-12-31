# Conventions (read on demand)

Cross-cutting facts; grep the section you need, never read whole. Areas: `conventions-backend.md` (cms-api), `conventions-frontend.md` (cms-admin, web, form-commons). Modules: `docs/modules/*.md`. Stale facts and the full text of each user decision (same label): `archive/conventions-archive.md`.

## Tooling
- Node 24.18, pnpm 11.5.2, turbo 2.11.9; root `pnpm build|test|lint|typecheck|format`. Pins: TypeScript 6.0.3 (ADR 0001), NestJS 11.2.7, Prisma 7.10.1 (not the 8.0 rc), Kysely 0.28.x (0.29+ is ESM-only, breaks CJS/ts-jest), graphql 17.0.2.
- pnpm minimumReleaseAge 1 day: pin versions released over 1 day ago; stale lock: `pnpm clean --lockfile && pnpm install`; new install scripts go into `allowBuilds`.
- New project: tsconfig extends `../../tsconfig.base.json` (`declaration: false` when noEmit); lint and prettier configs from `@abyss/base-config` (D2; build it after a clone and before a consumer lints); `lint` = `oxlint && eslint .`; exact-pinned devDeps; add to `abyss.code-workspace`.
- Oxlint 1.88: `extends` does not carry `plugins` (set per project); a11y via `jsx-a11y`; no conditional expect; `<output>` over `role="status"`; copy keys never start with `use`.
- Pre-commit (ADR 0018): husky + lint-staged run `pnpm format:staged`; never `--no-verify` / `HUSKY=0`.

## Testing & smoke
- Tier 2: `pnpm dev:stack` (`abyss-dev`, env from `.localEnv.agent`), then `E2E_STACK=dev pnpm e2e:spec <spec>`; stop: `pnpm dev:stack:stop`.
- Tier 3: `SMOKE_KEEP=1 pnpm smoke` (`abyss-smoke`, port 8080), then `E2E_STACK=smoke pnpm e2e:spec <specs>`; teardown `docker compose -p abyss-smoke down -v`. Re-test: `test-only` → retry set on the kept stack, `app` / `stack` → fresh run (no in-place rebuild, ADR 0021).
- Run specs with `pnpm e2e:spec` (per file); a plain `playwright test` run spends the purge/2FA limits.
- New cms-api env keys: docker-compose.smoke.yml `cms-api.environment` (secrets as `SMOKE_*` in smoke.sh); static settings: `scripts/stack/cms-api.env`. Smoke assertions: `scripts/smoke/<group>.sh`.
- e2e (`apps/e2e`, Playwright, `workers: 1`): specs share stack data and rate-limit counters; budget owner login 4 of 5 per 15 min, request-otp 4 of 5 per IP. Seeded: e2e-2fa, `E2E_READER_*`, `E2E_READER_2FA_*`. Mailpit: mail.<SMOKE_DOMAIN>.
- CI has no e2e job (user, T37g): e2e runs locally only.

## User decisions in force
- Coverage run scope (user 2026-12-24): run `run-coverage.mjs` only for a change that can alter the map (new file, new import, changed or new spec), and only for the specs related to it plus the feature's specs; never for logic-only changes.
- Merge dialog changed words (user 2026-12-24): own word comparison, no diff library (Q-CWH1); 2 000-word limit per side; saved side warning style, mine success style (Q-CWH2).
- Presence timings (user 2026-12-24): heartbeat every 60 s, entries live 150 s (canonical-values "Presence").
- E2e map updates (user 2026-12-18): whoever changes a source file decides its coverage-map entry (`test_map` procedure in AGENTS-SETUP.md) and makes it in that same change; no full `run-coverage.mjs` run per feature or to fix a stale map. Ask the user only when the entry is unclear.
- Map refresh for internal-only changes (user 2026-12-23): a change that only alters logic inside a file (no import, export or executed-set change) needs no map rebuild and no spec rerun; the map's stored hash may stay stale until the next planned coverage rebuild. Never rebuild the map or rerun specs for a single-identifier or single-line internal change.
- Audit fixes (user 2026-12-22): clear only high and critical findings; no major-version upgrade without the user's review.

Test runs and checkers
- Full e2e suite (2026-12-18): no agent starts it or any all-specs run (incl. `scripts/e2e-coverage/run-coverage.mjs`, ~3 h); only the user, by hand (`apps/e2e/README.md`). Ask the user before any run larger than a gate set.
- Test data on the dev stack (2026-12-22, collection-list-table): no seeding and no DB or snapshot change for a test; a DB change (e.g. resetting a test role's permissions) needs the user's yes at that step; a case that cannot be run on the stack is n/a with a Note when unit specs cover it.
- E2e gates (2026-12-05): a phase checkpoint runs only the gate set (smoke set, phase-changed specs, at most 8 focus specs), not the `pnpm e2e:affected` list; its per-feature final run is replaced by "Full e2e suite".
- Smoke scope (2026-11-12, ADR 0022): tier 3 covers only modules the feature touches or can affect; each spec has a flow tag; after a failed run only failed specs + fix scope re-run; old "Full e2e suite green" rows run scoped. Its full-run parts are replaced by the two rules above.
- QC report (2026-12-16): each qc / security-qc run appends a block to the feature's `qc-report.md` before reporting (job, tier, stack, runs, workers, pass/fail/skip per run, each failure's cause with evidence); deleted only at close with the user's yes.
- Shared smoke stack: one agent runs `pnpm smoke` at a time; no docker teardown without the manager's word; never touch another docker stack.
- ReviewerApiLock (user 2026-12-18): its spec runs at tier 2 on the dev stack, not in the tier 3 gate set (production mode serves no rate-limit reset route).
- Smoke-only overrides (rate limits, Turnstile test keys, Cloudinary dummies) only in docker-compose.smoke.yml / the smoke build, never production config.
- 2FA manage limit (2026-11-07): `TWO_FACTOR_MANAGE_RATE_LIMIT_IP` raised on smoke and dev only; production 5 per 15 min.
- Invite and OTP-cap limits (2026-11-09): `ACCOUNT_INVITE_*`, `OTP_ISSUE_RATE_LIMIT_ACCOUNT`, `PASSWORD_SUBMIT_*`, `PASSWORD_CHANGE_*` rate limits raised on smoke and dev only; production keeps its limits.
- Security checks on the dev database (2026-11-07): security-qc may read rows (`psql` / `docker exec`); no writes.
- Reviewer-toggle dropped (2026-11-02): its SEC-1 checks run at launch gate LG-D.

Accounts, env and secrets
- Env names are approved per task, names only in `.env.example`; values and production secrets (Cloudinary, Turnstile, SMTP) come from the user.
- Local-env access (2026-11-12): qc and security-qc read and write `.localEnv.agent`, values never printed (replaces "Check credentials" for that file).
- Check credentials (2026-11-01): qc reads only `E2E_OWNER_PASSWORD` from the stacks' `e2e-vars.sh`; the manager never reads `.localEnv.agent` values; limited-role check accounts only on the dev stack.
- Test accounts (2026-11-07): generate once, store in `.localEnv.agent`, reuse, sync a differing live account to it; never print values.
- Stack editor account (2026-11-28): each stack start seeds `editor` (`STACK_EDITOR_*`); admin checks use `STACK_2FA_*`; no new admin account.

Repo, CI, deploy, licence
- Git (2026-10-28): never commit under `tasks/`; `.agent-state/` is tracked.
- CI (T37): template triggers kept, never assume staging/develop exist; actions pinned to SHAs; publish waits for app checks (not e2e); agents never push.
- Deploy (T37): one cms-api image as init (`deploy:migrate`, committed migrations only; CI checks `content:generate --check`) and as main; docker-compose is local testing only.
- DevOps web deploy doc (2026-11-08): `docs/deployments/web.md` was a one-off job without a feature folder.
- Launch (2026-10-27): no public DNS, ingress or announced URL until phase LG passes and the user approves in writing; reviewer features OFF in production (`REVIEWER_FEATURE_ENABLED`, `WEB_STATUS_PAGE_ENABLED` false), ON in dev, demo, smoke (ADR 0014).
- Database (ADR 0012): Supabase Session pooler on 5432 only (never 6543, no direct), TLS `verify-full`, roles `abyss_api`, `abyss_backup`, migrator for DDL.
- LICENSE (2026-11-04): `AGPL-3.0-only`, never edit `LICENSE`; `NOTICE` holds copyright and the non-binding notify request; ask the user before making notification mandatory.
- picomatch GHSA-fc5q-39xc-vjpf (2026-11-18): the manager re-checks `npm view picomatch dist-tags` at each feature close and release tag; on 4.0.8+ refresh the lockfile, drop the ignore.
- effect GHSA-7589-6fvf-x4pw (2026-11-20): pnpm override `'effect@<3.22.1': 3.22.4` with a why / when-to-drop comment; no audit ignore, no CI flag change.
- Root typecheck (2026-11-30): leave it; APP_ENV is needed only for production.
- Web pod probes (2026-11-23): k8s probes stay TCP; `/health` only for the uptime check and image/compose checks.
- Backup job (2026-11-16): nightly, cms-api image, schedule from Secret `postgres-backup-schedule`; production only.
- Print CV (2026-11-23): reference CV PDFs in apps/web/public stay untracked, git- and docker-ignored; migration 0020 approved.
- CV-B mockup (2026-11-30): never commit `uiux/cv-type-b-preview.html`; untracked `uiux/` stays outside the format gate.

UI
- Prettier defaults + singleQuote. cms-admin look D23 (web palette A), no dark mode in v1; Button default `secondary`; dialog buttons end-aligned, secondary left, primary right, destructive at the left end (ADM-6).
- Schema builder announcement (2026-11-18): keyboard reorder announces "position 1 of 2" (production must match).

Product behaviour (spec-owned)
- Sensitive fields (Q5): reference.phone, company (root + experience), github, email.
- Web: reader-only session sharing; GraphQL queries + document reads, no introspection in production, limits in `GRAPHQL_LIMITS`.
- No write throttle in v1. Activity tracking: port with `none` adapter until `database` is scheduled.
- Owner creation (ADR 0005): one-time `/setup` while no owner, guarded by a setup token; `owner:bootstrap` CLI fallback.
- Remember me (2026-11-06): ticked = 30 days sliding; unticked = session cookie or 12 h idle.
- Shared human check (2026-11-19/20): Turnstile on the six public auth routes, one key pair for both hosts; e2e uses the always-pass test secret.
- Request duration log (2026-11-07): one info line per finished request, warn over 1000 ms; not health probes.
- Backups (2026-10-27, ADR 0013): opt-in by `BACKUP_STORAGE_*`; unset → both endpoints 404 `BACKUPS_NOT_CONFIGURED`; no enable flag.
- Backups checks (2026-11-10): a real-bucket download is launch gate LG-3; CBKC-12/13/15/16 accepted on lower-tier evidence.
- Media (ADR 0020): name + 8 hex of sha256; replace in place keeps the id; limits image 10, PDF 20, video 100 MB.
- Media provider (2026-12-05): audio allowed (50 MB); cms-api decides type by bytes.
- Local media provider (ADR 0021): in production only with `ALLOW_LOCAL_MEDIA_PROVIDER=smoke`; fake provider refused.
- Richtext images (D13): media references; web keeps an `img` only with the exact configured origin and a valid `data-media-id`.
- Draft-publish (2026-11-02, flow content-editing): `publishState` derived, never stored, not in GraphQL; every save bumps the version; no bulk discard.
- Header restructure (ADR 0026): header data kept via `--data-step`, never `--allow-destructive`.
- Schema field types (2026-11-18): adds biginteger, float, double, time, enumeration; D24 and content-schema.md own the format.
- Text input and defaults (2026-11-18): fixed defaults, applied by cms-admin to new documents only; never a secret.
- Schema open (2026-11-30): open from the schema folder while the save switch is on; slug read only.
- Schema open copy (2026-11-30): refusal toast text unchanged; SCHEMA_READ_FAILED reworded per DR1.
- Web API token scope (2026-11-08): keeps `*` read on all stacks.
- Anonymous CV on refetch failure (2026-11-09): keep the anonymous CV, no error.
- cv-b (2026-11-29): generic 403 for no-read actors on CV APIs; invited test accounts disabled after each run.
- CV-B owner-only (2026-11-27): `*` never covers `page-cv-a`, `profile`, `page-cv-b`; only role `owner` of privileged accounts signs in on the web.
- CV-B module doc (2026-11-28): `docs/modules/web/cv-b.md`.
- CV-B layout (ADR 0028): role in the sealed session cookie; one ATS column.
- Reviewer console (2026-12-13): per-address entry cooldown; reviewer reads only `@ReviewerReadable()` routes.
- Audit log (2026-12-31, audit-log-redesign): no backfill of old audit rows (new columns nullable); changes only for security-relevant writes (SA-13 table); IP stored as an HMAC only, never raw; sign-in rows only for requests that passed Turnstile and have a body (SA-11, SA-12); tier 2 proof accepted for the AuditLogs and AuditLogsPage e2e specs.

## Gotchas
- zsh does not word-split a `$VAR` holding several docker args: pass them explicitly.
- `pnpm audit` known dev-only findings: sprintf-js (moderate), braces 3.0.3 (high, no patch).
- CI: run `.github/scripts/affected.test.sh` after changing `affected.sh` or workflow routing; no CI file references docker compose.
- Publish: build args (VITE_API_BASE_URL, NEXT_PUBLIC_*) come from `vars` in `_publish.yml`, never secrets.
- Prettier (`@abyss/base-config`) trims whitespace inside `className` template literals (`pg-box${x ? ' a' : ''}` loses the space); build conditional class lists with `[...].filter(Boolean).join(' ')`.

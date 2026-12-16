---
flow: affected-e2e
replaces: 
summary: Runs only the Chromium e2e specs of the modules and apps a change affects, chosen by a script from the module map, one hop of the code graph and a table of shared surfaces; tests flaky in parallel run apart from a reviewed list; the full suite runs once, before each release tag
---

# Affected e2e runs: spec

Part of the [project spec](../../../SPEC.md). Flow `affected-e2e`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Behaviour

A developer or qc runs `pnpm e2e:affected` against a kept stack. A script, not an agent, takes the changed files, places each in its module, takes the e2e specs of that module's flows, follows the code graph one hop into the modules that import the change, keeps only the specs of the apps the change affects, and runs them on Chromium. Shared surfaces (wiring, global guards, config, migrations, auth and session, the API contract, shared packages, app shells) widen the run to every spec of an app by one rule table; repo-wide files (workspace, stacks, the e2e runner, unknown paths) run the smoke set. Whatever the script cannot decide runs wider, but never the full suite: only the release run does (AE-11). Phase checkpoints and the feature run use this effective scope; the full suite runs once, before each release tag (AE-11). Tests that fail only under parallel load run apart, after every other test, from a reviewed list, and must still pass (AE-13 to AE-15). The full decision is D26 in Decisions below; design ADR 0036.

## Requirements

New requirements of this flow go here with ids `AE-<n>`.

### Run modes

- **AE-1 Commands that run the full suite (2026-11-28, user request: "default run full test"; amended 2026-12-16, user: "Không khuyến khích chạy full e2e nữa").** `pnpm e2e`, `pnpm e2e:spec` with no spec and `SMOKE_E2E=1 pnpm smoke` keep running every spec when called. Only the release run calls them (AE-11, AE-18; amended 2026-12-16, user: "giờ chỉ chạy default full suite test trước khi release thôi những chỗ khác bỏ đi"); no selector result, checkpoint, feature run or task runs the full suite. Below a release, qc's runs take their specs from `pnpm e2e:affected`.
- **AE-2 Command and options.** `pnpm e2e:affected [--base <git ref>] [--list]`. Without `--list` it prints the summary (AE-8) and runs the selected specs through `pnpm e2e:spec <spec paths>`, so the stack choice (`E2E_STACK`), the stack health check and the Chromium project are those of `pnpm e2e:spec`; the selector never calls `pnpm e2e:spec` with no spec (its widest result is the smoke set plus app scopes). With `--list` it prints the summary and the spec paths (relative to `apps/e2e`, one per line) and runs nothing, so qc can copy them into the `Test scope` line of a checklist. The exit code of a run is Playwright's.
- **AE-11 Effective scope below a release; the full suite once, before a release (2026-11-28, user: one full run at the feature end; amended 2026-12-05, user: gate set at phase checkpoints; amended 2026-12-16, user: no more full e2e runs by default, "the full suite moves to release or a periodic run, not dropped"; amended 2026-12-16, user: one full run only, before the release tag, "phương án 1").**
  1. **Phase checkpoint:** the gate set is the smoke set, plus the effective scope of `<phase base>..HEAD` (`pnpm e2e:affected --base <phase base> --list`), plus the planner's focus specs (at most 8).
  2. **Feature run:** once per feature, after its last phase checkpoint has passed and before the feature checks, qc runs the smoke set plus the effective scope of `<feature base>..HEAD` on the full stack of the feature's `HEAD`. It replaces the full-suite final run. The feature closes only when it is green; its result is the feature checklist row "Feature e2e run green on the full stack (effective scope)", `Note` naming the commit and `specs <n> of <total>`.
  3. **Release run:** before the release commit (`release-tag` sitting 1), the full suite on a fresh full stack of the release candidate on `develop`; the release waits for it to be green. This is the only full-suite run.
  4. **No periodic run (2026-12-16, user, Q-AE10: no):** no full run is offered or run by time or between releases; a regression the effective scope misses is found by the next release run.
  5. A failed run is re-checked by re-test rounds (AE-16), never by the whole scope or suite a second time. No task, trial, phase checkpoint, feature run or selector result runs the full suite; only the release run does (point 3).

  Where and on which commit the release run happens: AE-18.
- **AE-18 Where the full suite runs (2026-12-16, user question "full suite chạy ở đâu?"; answered Q-AE13; amended the same day: one run, before the release tag (Q-AE10 no; Q-AE14 and Q-AE15 no longer apply); design ADR 0036 decision 9).**
  1. **Machine:** only the developer machine of the session, on the local full stack (`pnpm smoke` in kept mode, compose project `abyss-smoke`, port 8080), the same stack as every tier 3 run. CI runs no e2e (`.github/workflows/ci.yml`; user 2026-12-15: CI is not changed); there is no shared or remote test environment.
  2. **Who:** qc runs it, dispatched by the manager from `release-tag` sitting 1; the user may run the same commands by hand and report the result. The manager writes the `Last full e2e run: <date> <hash> <passed>/<total>` line in `project.md` after the run has reached every spec, green or not (a record of the last release run; it triggers nothing).
  3. **Commit and stack:** `develop` `HEAD` with a clean tree (the release candidate), in `release-tag` sitting 1 before the release commit, on a fresh full stack with images built from that commit; a kept stack of another commit is stopped first. Every release runs it, even when an earlier run covered the same commit.
  4. **What the machine needs:** Docker running with room for the stack's containers at the measured worker count (AE-17 point 1) and its images; port 8080 free; Node and pnpm of the repo (`pnpm install` done); Chromium for Playwright (`pnpm --filter @abyss/e2e browsers:install`); `.localEnv.agent` with the stack account logins (`pnpm smoke` generates missing ones, ADR 0020). Nothing external: mail goes to the stack's Mailpit, the human check uses the dummy token, every other secret is generated per run. The run uses the `project.md` `e2e shard` and `e2e fail-fast` commands, with the spec that resets the owner password run alone after the shards, and `--retest` for re-test rounds (AE-16).
  5. **Failures:** a release run's failures are fixed and re-tested (AE-16) before the release commit; the release waits until every spec has passed in some round.

### Changed files (F0)

- **AE-3 What counts as changed.** F0 is the union, without repeats, of: the files changed between the base and `HEAD` (renames give both the old and the new path; deleted files included), and the staged, unstaged and untracked files of the working tree (files git ignores excluded). The base is `--base`, else the merge-base of `HEAD` and `develop`. An unknown base stops the command with an error and runs nothing. An empty F0 runs the smoke set (amended 2026-12-16: was the full suite).

### The walk

- **AE-4 Graph is current first.** Before the walk the command runs `graphify update .`, so the graph holds the working tree, uncommitted and untracked files included. When `graphify` is not installed, the update fails or `graphify-out/graph.json` cannot be read, there is no walk: a changed module file still takes its module's flow specs (AE-6 rule 3 needs no graph), and every other file that needed the walk takes its app scope; the summary says why.
- **AE-5 One-hop walk with one seen set (amended 2026-12-16: was a walk with no depth limit).** The script reads `graphify-out/graph.json` and turns the edges `imports`, `imports_from`, `re_exports` and `dynamic_import` into file-level edges (each end is the `source_file` of its node). From each changed file it follows importers inside the file's own module and through files of no module, and stops at the first file of another module: that module is reached (one hop) and its importers are not followed. One seen set covers the whole walk, so a file enters it once; the script removes repeats, never an agent. The summary shows the count of files walked and of modules reached.

### Files to specs

- **AE-6 Mapping by module, first match decides (amended 2026-12-16, user: "effective module"; selection by spec tags and the module map)**, for each changed file (F0):
  1. A row of the rule table (AE-7), shared surfaces included, takes that row's scope.
  2. A spec file `apps/e2e/tests/*.e2e.spec.ts`: that spec. A shared e2e file in `apps/e2e/src` (not a selector file): every spec that imports it, directly or through another `apps/e2e/src` file.
  3. A file inside a module folder (`docs/modules/module-roots.txt`): every spec tagged with a flow (`@<flow>`, ADR 0022 decision 3) whose `FLOW.md` `modules:` names that module, kept or dropped by AE-10; then the modules the one-hop walk reaches (AE-5) add their flows' specs the same way. A module that no flow names adds its app scope.
  4. A file of no module in an app or package folder: the modules the walk from it reaches (through files of no module, AE-5) add their flows' specs as in rule 3; when it reaches none, its app scope (a `packages/form-commons` file: `cms-admin` and `web`; an `apps/e2e` file: the smoke set, no `@e2e` tag exists).
  5. A file the walk finds is never matched against `app` or `smoke` rows (a route table that imports every page adds no scope).

  The scope is the union of what every file adds, plus the untagged specs (AE-12). An app scope adds every spec tagged `@<app>`; a smoke scope adds the smoke set (the specs tagged `@smoke`, `project.md` `e2e smoke set`). No scope is the whole suite. The module-to-flow map is read from `module-roots.txt` and the `FLOW.md` `modules:` lines (index `docs/modules/MODULES.md`), never copied into the script.
- **AE-7 Config rule table and shared surfaces (2026-11-28, user request: "config-level changes test by app scope or full, by their reach"; amended 2026-12-16, user: "a list of shared surfaces (config/env, App.module, global middleware/guards, auth/session, migrations, shared packages) widens the scope").** Rows are checked top to bottom; the first match decides. Paths are from the repo root; `<app>` is `cms-api`, `cms-admin` or `web`. Rows 11 to 19 are the shared surfaces.

  | # | Changed path | Scope |
  |---|---|---|
  | 1 | The selector's own files in `apps/e2e/src` and the `e2e:affected` script line of the root `package.json` | | smoke |
  | 2 | `**/*.md`, `docs/**`, `.claude/**`, `.agent-state/**`, `tasks/**`, `graphify-out/**`, `demo/**`, `.github/**`, `.husky/**`, `LICENSE`, `NOTICE`, `abyssdev.code-workspace`, `**/.env.example` | none |
  | 3 | Lint and format config: `**/eslint.config.*`, `**/oxlint.config.*`, `**/.prettierrc*`, `.prettierignore`, `packages/base-config/**` | none |
  | 4 | Unit and integration tests: `apps/{cms-api,cms-admin,web}/test/**`, `packages/*/test/**`, `**/*.test.ts(x)` and `apps/cms-api/**/*.spec.ts` outside `apps/e2e/tests`, `**/vitest.config.*`, `apps/cms-api/jest.config.*` | none |
  | 5 | Release and registry scripts: `scripts/release*`, `scripts/local-registry-push*`, `scripts/lib/demo-seed.sh` | none |
  | 6 | Workspace and build: root `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `.nvmrc`, `.dockerignore` | | smoke |
  | 7 | Stacks: `docker-compose.*.yml`, `scripts/smoke*`, `scripts/smoke/**`, `scripts/stack/**`, `scripts/db/**`, `scripts/lib/stack-seed.sh`, `scripts/lib/expected-output.sh`, `scripts/dev-stack.sh`, `scripts/e2e-spec.sh` | | smoke |
  | 8 | The flaky-warning list `apps/e2e/flaky-warning.json` (AE-13) | the specs its entries name (before and after the change) |
  | 9 | The e2e runner: `apps/e2e/playwright.config.ts`, `apps/e2e/package.json`, `apps/e2e/tsconfig.json` | | smoke |
  | 10 | An app's image and build config: `apps/<app>/Dockerfile`, `apps/<app>/package.json`, `apps/<app>/tsconfig*.json`, `apps/<app>/*.config.*` (Vite, Next, Nest, Prisma, PostCSS), `apps/web/turbo.json`, `apps/cms-admin/nginx*`, `apps/cms-admin/index.html`, `apps/<app>/public/**` | app `<app>` |
  | 11 | The API contract the frontends mirror: `apps/cms-api/src/contract/**`, `apps/cms-api/content/public-constants.json` | app `cms-api`, app `cms-admin` and app `web` |
  | 12 | The GraphQL schema: `apps/cms-api/content/schema.graphql` | app `cms-api` and app `web` |
  | 13 | cms-api wiring and global pipeline: `apps/cms-api/src/main.ts`, `App.module.ts`, `App.setup.ts`, `Bootstrap.setup.ts`, `apps/cms-api/src/common/**`, `apps/cms-api/src/infrastructure/**` | app `cms-api` |
  | 14 | Access core guards: `apps/cms-api/src/modules/access/{http,domain,document-auth}/**` | app `cms-api` |
  | 15 | cms-api config, data and runtime folders: `apps/cms-api/src/config/**` (the env schema), `apps/cms-api/prisma/**` (migrations), `apps/cms-api/src/generated/**`, `apps/cms-api/content/**`, `apps/cms-api/backup/**` | app `cms-api` |
  | 16 | Auth and session, cms-api: `apps/cms-api/src/modules/identity/**` | app `cms-api`, app `cms-admin` and app `web` |
  | 17 | Auth and session, frontends: `apps/cms-admin/src/features/auth/**`; `apps/web/src/features/{auth,session}/**`, `apps/web/src/apis/server/**`, `apps/web/src/app/api/**` (the BFF) | its app |
  | 18 | Shared package: `packages/form-commons/**` | app `cms-admin` and app `web` |
  | 19 | App shells: `apps/cms-admin/src/main.tsx`, `apps/cms-admin/src/{app,apis,components,configs,libs,utils}/**` except `configs/locales/**`; `apps/web/src/{proxy.ts,instrumentation.ts,InstrumentationNode.setup.ts}`, `apps/web/src/app/{layout.tsx,error.tsx,global-error.tsx}`, `apps/web/src/{apis,components,configs,libs,utils}/**` | its app |
  | 20 | Any other file under `apps/` or `packages/` | rules 2 to 4 of AE-6, with AE-10 |
  | 21 | Any other file | | smoke |

  Rows 1, 6, 7, 9 and 21 were `full` until 2026-12-16 (user: the full suite only before a release); they now take the smoke set: the selector's own logic is proven by its unit tests, the stack and runner rows by the stack checks of the tier 3 start, and a repo-wide change is left to the release run beyond the smoke set.
  A new path rule or shared surface is one new row in this table and in the script's rule table, nothing else (D26).
- **AE-10 Effective apps (2026-11-28, user request: "if a changed file in the api app affects admin or web, add those tests to the list too"; amended 2026-12-16, user: "only the affected apps", "app selection by the behaviour of endpoints the app calls, not only the interface").** cms-admin and web call cms-api over HTTP, so no import edge links them; a flow that names a cms-api module and a cms-admin or web module records that the frontend calls that module's endpoints. For each flow AE-6 adds, the selector keeps the flow's specs by the app of the module that reached it, and prints one line per reach into another app (`<file> -> cms-admin | web (<reason>)`):
  1. **Reached through a cms-api module:** every spec of the flow, whatever its app tags (a behaviour change of an endpoint can break the frontend that calls it, even with the interface unchanged); never narrowed to the `@cms-api` ones.
  2. **Reached through a cms-admin or web module:** only the specs of the flow tagged with that app; a frontend change never selects the other frontend's specs or the specs without that app's tag.
  3. **The `graphql` module** (`apps/cms-api/src/modules/graphql`) reached from a changed file: every spec tagged `@web` (the web page queries are written against it).
  4. **Shared surfaces** (AE-7 rows 11 to 19) reach whole apps by their row. App scope `cms-api` is every spec tagged `@cms-api`, which by ADR 0022 decision 3 includes each cms-admin and web spec that sends a request to cms-api.

  A cms-api change that reaches cms-admin or web by none of these adds no spec of theirs. Dropped on 2026-12-16: "a cms-api `*.constants.ts` file whose walk reaches the contract module" (the contract folder is the surface, row 11).

### Output

- **AE-8 Short summary.** The command prints at most about 20 lines: the base commit, the F0 count, the walk (`walk: <files> files, <modules> modules reached`), the scope kind (`smoke`, `apps <list>`, `flows <list>`) with one line per widening (`<file> -> app <app> | smoke (rule <row>)`) and per reach into another app (AE-10), `untagged: <n> specs` (AE-12), and `specs <n> of <total>`. Spec paths are printed only with `--list`. When every file of F0 takes a `none` row, it prints `scope empty: <reason>`, exits 0 and runs nothing (the untagged specs are not added to an empty scope).
- **AE-9 Script, not agent.** Every step from F0 to the spec list is done by the script, deterministic for the same tree and graph, with no network and no LLM call; after the graph update it takes under 10 s on this repo.

### Untagged specs, flaky tests and parallel runs

Added 2026-12-16 (user request and accepted amendments, feature audit-logs handoff "User request 2026-12-16"). Design: ADR 0036.

- **AE-12 Untagged specs always run.** A spec with no flow tag (only app and run-kind tags such as `@serial` or `@group-<name>`) is added to every non-empty scope, whatever changed.
- **AE-13 Flaky-warning list.** Tests that fail only under parallel load are listed in one file, `apps/e2e/flaky-warning.json`, read by the e2e config; never by a tag written into the spec. Each entry names the spec file, the test title as Playwright lists it, the finding or follow-up it opened, the date it was added and one line of note. Only qc edits the list, and each change is committed through the commit gate with the user's yes; no script writes it. An entry without a finding or follow-up id is refused by the e2e contract check.
- **AE-14 Flaky-warning pass.** A listed test runs in no other project: it runs in its own project `flaky-warning`, on one worker, after every other test of the run (after the serial pass), with no retry. It must pass: a failure there fails the run like any other. A test enters the list only when it failed in a parallel or group pass and then passed in two fresh, unchanged reruns alone (one worker, the same stack and commit); a test that also fails alone is a bug: a finding, never an entry. The runner does the two reruns itself after a failed pass and prints `flaky-warning candidate` or `fails alone` per failed test.
- **AE-15 Leaving the list, and its cap.** An entry leaves the list when, after its fix and with the entry removed, its spec runs with the smoke set in the parallel pass at the run's worker count with `--repeat-each=5`, with no failed and no flaky test; otherwise it stays. The list holds at most 10 tests; the contract check fails above that, and qc reports `blocked` so the user picks which test is fixed first. While a test is listed its finding stays open, and the feature that opened it does not close with it unscheduled.
- **AE-16 Re-test rounds rerun only what did not pass.** `pnpm e2e:spec --retest` reruns, per pass, the tests that failed in the last run of that pass (`--last-failed`) and the tests that run did not reach (stopped early by `--max-failures`); nothing else, and no worker recount of the whole scope. A `stack` or `app` fix adds the smoke set (`test-tiers`).
- **AE-17 Parallel run hygiene.**
  1. **Worker count measured:** the most workers a run may use is measured on the kept full stack with `--repeat-each=3` at 2, 4, 6 and 8 workers: the highest count with no failed test and no container restart, OOM or request timeout; recorded in `apps/e2e/README.md` "Parallel runs" and set as the runner's top tier.
  2. **No fixed waits:** no spec or e2e helper waits a fixed time (`waitForTimeout`); it waits for a state a user sees, and the e2e lint config refuses the call.
  3. **Sign-in reuse:** a worker signs the owner in once and every later test of that worker starts from the stored browser state, stored again at the end of each test (the refresh token rotates, D9); a refused state signs in again. Specs that test sign-in, sessions, remember-me, 2FA, password or the human check keep signing in through the form.
  4. **Per-worker data:** data a parallel spec creates carries the run id and the worker index in its name, and the spec reads and counts only its own rows.
  5. **No retried pass on CI:** a CI-mode run (`CI` set) fails on a test that passed only on retry (`failOnFlakyTests`). CI runs no e2e job today; this changes no CI file.

## Acceptance

Criteria 1 to 14 and 16 to 21 run on a scratch change (reverted after) with `pnpm e2e:affected --list`, or in `pnpm --filter @abyss/e2e test:unit` on a fixture graph and fixture lists. Criteria 15 and 22 to 26 are checked on the checklists that run them.

1. Only Markdown changed: `scope empty`, nothing runs, exit 0.
2. A changed file in `apps/cms-api/src/modules/backups`: the specs of the flows that name `backups`, plus the specs of the flows of the modules whose files import the changed file directly (one hop), plus the untagged specs, and no other spec.
3. A changed shared e2e file (for example `apps/e2e/src/Mailpit.client.ts`): exactly the specs that import it, directly or through another `apps/e2e/src` file, plus the untagged specs.
4. A changed `pnpm-lock.yaml`, `docker-compose.smoke.yml` or `apps/e2e/playwright.config.ts`: the smoke set plus the untagged specs, with the rule row in the summary; never the full suite.
5. A changed `apps/web/Dockerfile`: every spec tagged `@web` and the untagged specs, no other.
6. A new untracked file in a module folder that a changed file imports: it is in F0, and the module's flow specs are selected.
7. A fixture graph where module A's file is imported by module B's file, which is imported by module C's file: a change in A selects the flows of A and B, not of C; a file reachable by two paths is counted once.
8. `graphify-out/graph.json` moved away: a changed module file still selects its module's flow specs; a changed file of no module takes its app scope; the summary names the reason.
9. No change at all against the base: the smoke set plus the untagged specs.
10. A change to one of the selector's own files: the smoke set plus the untagged specs (rule 1).
11. `pnpm e2e` and `SMOKE_E2E=1 pnpm smoke` still run every spec (AE-1).
12. A changed file in `apps/cms-api/src/modules/media`: the list holds the cms-admin specs tagged `@media` (the flow also names cms-admin media modules), and the summary prints the `-> cms-admin (flow media)` line (AE-10 point 1).
13. A changed `apps/cms-api/content/public-constants.json` or a file in `apps/cms-api/src/contract`: every spec tagged `@cms-api`, `@cms-admin` or `@web` (row 11); a changed cms-api `*.constants.ts` outside the contract folder that the contract imports selects only its module's flows (AE-10, dropped reach).
14. A changed `apps/cms-api/content/schema.graphql`: every spec tagged `@web` plus every spec tagged `@cms-api` (AE-7 row 12).
15. The feature checklist of each feature closed from now on holds one row `Feature e2e run green on the full stack (effective scope)` (`T3 cli`, qc) that ran after the feature's last phase checkpoint and before every other feature-check row, with a `Note` naming the commit and `specs <n> of <total>`; no task, phase checkpoint or feature checklist row runs the full suite (AE-11).
16. A changed file in a cms-admin module (for example `apps/cms-admin/src/views/audit-logs`): only the specs of its flows tagged `@cms-admin`, plus the untagged specs; no spec tagged only `@web` or only `@cms-api` (AE-10 point 2).
17. A changed file in each shared surface (AE-7 rows 11 to 19; one fixture path per row): the row's app scope, with the row in the summary; `apps/cms-api/src/modules/identity` gives all three apps.
18. A cms-api module that no flow names: its app scope `cms-api`.
19. The summary prints `untagged: <n> specs`, and the `--list` output holds every untagged spec in a non-empty scope and none in an empty one (AE-12).
20. A changed `apps/e2e/flaky-warning.json`: the specs its entries name before and after the change (row 8).
21. The e2e contract check fails on a flaky-warning entry without a finding id, on a spec file that does not exist, on a title not found in that spec, on two entries for one test, and on 11 entries (AE-13, AE-15).
22. `playwright test --list` shows a listed test only under project `flaky-warning` and in no other project; a run of its spec runs it after the serial pass, on one worker (AE-14).
23. A test made to fail only under parallel load and pass alone is printed `flaky-warning candidate`; a test that fails alone is printed `fails alone`; the run's exit status is non-zero in both cases (AE-14).
24. `pnpm e2e:spec <specs> --retest` after a run with one failure and a `--max-failures` stop reruns only the failed test and the tests not reached (AE-16).
25. No `waitForTimeout` in `apps/e2e`, and `pnpm --filter @abyss/e2e lint` fails on a new one (AE-17 point 2).
26. `apps/e2e/README.md` "Parallel runs" holds the dated worker measurement (per count: wall time, failed and flaky tests, stack errors), and the runner's top tier equals the measured count (AE-17 point 1).
27. The `release-tag` skill runs the full suite in sitting 1 before the release commit, on the developer machine on a fresh full stack of `develop` `HEAD`, and waits for it to be green; the qc and manager agent texts and `project.md` name that one run, the machine needs, its failure handling and who writes `Last full e2e run`, as AE-18 says; no text offers a periodic or time-based full run, and no CI file or scheduled job is added (AE-11 point 4, AE-18).

## Decisions

**D26 Affected e2e selection (added 2026-11-28, user request; SPEC `affected-e2e`; amended 2026-12-16, user request "effective module and effective apps" with its accepted amendments, design ADR 0036).** Which e2e specs a change needs is computed by one script owned by the e2e support module (`apps/e2e/src`), the module that already owns the spec tags (ADR 0022 decision 3); agents run it and copy its output, they never redo its steps.

- Mapping is by module first (AE-6): a file's module, then the flows that name it, then the specs tagged with those flows. The graph walk is file level over graphify's import edges (AE-5) and stops one hop past the change's module: a deeper chain goes through a shared surface or is left to the release run. Replayed phase ranges with the unlimited walk selected 81 to 83 of 83 specs (2026-12-05).
- Path rules and shared surfaces live in one ordered rule table (AE-7) read top to bottom; a new kind of config file or shared surface is one row. The mapping from modules to flows is read from the `FLOW.md` `modules:` lines and from `docs/modules/module-roots.txt`, never copied into the script.
- Uncertain means wider, never narrower, and never the full suite: an unknown path runs the smoke set, a module no flow names and a file no walk can place run their app, untagged specs always run (AE-12).
- Effective apps (AE-10): a cms-api change reaches a frontend by the flows that join their modules (the frontend calls that module's endpoints: behaviour, not only interface), by the `graphql` module and by the shared surfaces; a frontend change keeps only its own app's specs.
- Phase checkpoints and the feature run take their scope from the script (AE-11 points 1 and 2); the full suite runs once, before each release tag, and never periodically (AE-11 points 3 and 4). This replaces the 2026-12-05 rule (no checkpoint used the script) and the full-suite final run per feature.
- Tests flaky under parallel load are moved by reviewed commits to the `flaky-warning` list and pass, which run them alone after everything and still require them to pass (AE-13 to AE-15); a test that fails alone is a bug.
- Built by core-builder (selector, runner) and qc (config, list, specs) (Q-AE4; feature audit-logs Phase 4).

## Out of scope

- Selecting unit or integration tests: they run as today (`pnpm test`, the cms-api integration command).
- Browsers other than Chromium, and new sharding (the full runs use the existing `e2e shard` command, AE-18 point 4).
- A CI job that runs e2e specs (AE-17 point 5 sets only the config line), a scheduled job, or a shared or remote machine for the full suite (AE-18 point 1).
- Changing how `pnpm smoke` builds or starts the stack.
- Tagging the untagged specs with flows (AE-12 runs them meanwhile).

## Answered questions

Answered by the user on 2026-11-28:

- **Q-AE1** The full suite stays the default: `pnpm e2e`, `pnpm e2e:spec` with no spec and `pnpm smoke` are unchanged; `pnpm e2e:affected` is opt-in (AE-1). Amended 2026-12-16: the commands are unchanged, but qc's runs below a release take their scope from `pnpm e2e:affected` (AE-11).
- **Q-AE2** Without `--base` the base is the merge-base of `HEAD` and `develop` (AE-3).
- **Q-AE3** A diff whose files all take a `none` row runs nothing and prints `scope empty` (AE-8); a diff with no file at all still runs the full suite (AE-3). Amended 2026-12-16: it runs the smoke set; only the release run runs the full suite.
- **Q-AE4** core-builder builds the selector in `apps/e2e/src` (D26), with the root `package.json` script line.
- **Q-AE5** The manager updates the `test-tiers` skill and the qc text at the feature close, so qc's test scope becomes the command's output (D26). For the 2026-12-16 amendment: the manager updates them in task AL-31, and they apply to runs started after checkpoint AL-E passes; AL-C keeps the earlier rules.

Answered by the user on 2026-12-16 ("có", feature audit-logs handoff "User request 2026-12-16"):

- **Q-AE6** The full suite moves to a release and a periodic run; it is not dropped (AE-11). Amended 2026-12-16 (Q-AE10): the release run only.
- **Q-AE7** Shared surfaces widen the scope (AE-7 rows 11 to 19); apps are selected by the behaviour of the endpoints they call, not only the interface (AE-10); selection reads spec tags and the module map, and untagged specs always run (AE-6, AE-12).
- **Q-AE8** The flaky list is a file the e2e config reads, not a tag the script writes into specs; it changes only through the commit gate; each entry opens a finding or follow-up; it has an exit (a clean repeated parallel run) and a size cap; a test that fails alone is a bug; listed tests must still pass (AE-13 to AE-15).
- **Q-AE9** The worker count is measured with `--repeat-each`; re-test rounds rerun only failed and not-run tests (`--last-failed`); fixed waits are replaced, the sign-in is reused through stored state, data is isolated per worker, and `failOnFlakyTests` is on for CI-mode runs (AE-16, AE-17).

Answered by the user on 2026-12-16 (design e2e-full-suite-location):

- **Q-AE10** No periodic full run: the full suite runs once, before each release tag (AE-11 points 3 and 4; user: "phương án 1").
- **Q-AE13** Full runs happen only on the developer machine; no CI job and no scheduled job (AE-18 point 1).
- **Q-AE14** No longer applies: it skipped the release run after a green periodic run of the same commit; with no periodic run every release runs the suite (AE-18 point 3).
- **Q-AE15** No longer applies: it routed periodic-run failures; only the release run remains, and its failures are fixed before the release commit (AE-18 point 5).

## Open questions

- **Q-AE11** Exit check `--repeat-each=5` with the smoke set, list cap 10 (AE-15)? Recommended: yes (10 repeats doubles the cost for a test that already passed alone twice).
- **Q-AE12** One hop past the change's module (AE-5)? Recommended: yes (the unlimited walk selected almost every spec).


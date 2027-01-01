---
flow: affected-e2e
replaces:
summary: A script picks the Chromium e2e specs a change can affect from the module map, the import lists and a hand-written spec-to-flow map, and widens to the full suite when it cannot place a file; the runner runs specs on one worker in file order, each spec restoring the baseline snapshot and resetting rate limits itself; the coverage map of which spec ran which file gets a coverage run only for a change that can alter it, on the related specs and the specs of the feature in progress
---

# Affected e2e runs: spec

Part of the [project spec](../../../SPEC.md). Flow `affected-e2e`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Behaviour

A developer or qc runs the selector (`scripts/e2e-affected/select.mjs`, AE-2). A script, not an agent, takes the changed files (AE-3), classifies each one in a fixed order (AE-6) using lists built from the repo (AE-19) and stored answers (AE-20), adds every module that imports a selected module (AE-5), and turns the modules' flows into specs through the hand-written spec-to-flow map (AE-21). A file it cannot place selects the full suite and is listed for the user to answer. With `--base` or `--files`, a source file is selected by the coverage map instead (AE-25). It prints the selection, writes it to a file and, with `--run`, hands it to the runner, which runs one Chromium project on one worker in file order (AE-22); each spec restores the baseline and resets rate limits itself (AE-23). The decision is D26 below.

## Requirements

New requirements of this flow go here with ids `AE-<n>`. Retired ids are never reused.

### Run modes

- **AE-1 Commands that run the full suite (2026-11-28, user request: "default run full test"; amended 2026-12-16).** `pnpm e2e` (one `playwright test` run of every spec), `pnpm e2e:spec` with no argument (every spec, through the runner, AE-22) and `SMOKE_E2E=1 pnpm smoke` keep running every spec when called. The selector never calls them. When each is used: AE-11.
- **AE-2 Command and options (amended 2026-12-16).** `node scripts/e2e-affected/select.mjs [--base <git ref>] [--files a,b,c] [--run]` (`--json` prints `{ specs, full }` and writes nothing, for `build-spec-source.mjs`). Without `--run` it prints the selection (AE-8), writes the spec paths, one per line as `tests/<spec>`, to `apps/e2e/affected/selected.txt`, and runs nothing; no stack is needed. With `--run` it then runs `bash scripts/e2e-spec.sh <spec paths>` and exits with the runner's code; an empty selection prints `nothing to run` and exits 0. `pnpm e2e:affected` is this script with `--run` already set (root `package.json`), so it always runs the selection and needs a kept stack (Q-AE19).
- **AE-11 Where the selector and the full suite are used (2026-11-28, user: one full run at the feature end; amended 2026-12-05 and 2026-12-16, user: "phương án 1", then "bỏ phần trước mỗi release"; status 2026-12-16: decided, agent texts updated, see Q-AE20).**
  1. **Phase checkpoint:** the gate set is the smoke set, plus the selection of `<phase base>` (`--base <phase base>`, without `--run`), plus the planner's focus specs (at most 8).
  2. **Feature close:** no full run. The feature checks run tiers 1 and 2 of the feature checklist only. The full suite is started by the user by hand (`apps/e2e/README.md`, "Run the full suite by hand"); no checklist row or check requires its result. This is not a run qc or an agent starts.
  3. **No release run and no periodic run (Q-AE10):** no full run is started before a release, by time, or between features.
     3a. **Limit:** at most one full-suite run per feature and at most one per qc session; a re-test round never runs it, and security-qc never runs an e2e spec (`test-tiers` "Full suite limit").
  4. A failed run is re-checked by the re-test rounds of `test-tiers`, never by the whole selection or suite a second time.

  Where and on which commit a full run happens: AE-18.

- **AE-18 Where the full suite runs (2026-12-16, Q-AE13; amended 2026-12-17: by hand only, no feature close or agent run; status: decided).**
  1. **Machine:** only the developer machine of the session, on the local full stack (`SMOKE_KEEP=1 pnpm smoke`, port 8080). CI runs no e2e (user 2026-12-15); there is no shared or remote test environment.
  2. **Who:** the user, by hand, on the stack of point 1 (the commands in `apps/e2e/README.md`). No agent starts it. The user may record the result as `Last full e2e run: <date> <hash> <passed>/<total>` in `project.md`; the record triggers nothing.
  3. **Commit and stack:** the commit under test with a clean tree, on a fresh full stack built from that commit; a kept stack of another commit is stopped first.
  4. **What the machine needs:** Docker with room for the stack, port 8080 free, Node and pnpm of the repo (`pnpm install` done), Chromium for Playwright (`pnpm --filter @abyss/e2e browsers:install`), `.localEnv.agent` with the stack logins (`pnpm smoke` generates missing ones, ADR 0020). The run is `pnpm e2e:spec` with no argument on that stack: one run, one worker, file order (AE-22).
  5. **Failures:** fixed and re-tested before the feature checks; the feature waits until every spec has passed in some round.
  6. **Infrastructure failures:** a stack or machine failure during the run is not a spec failure and not a flaky finding; the run resumes the unreached specs on a fresh stack of the same commit (`test-tiers` "Infrastructure failure in a run"). It does not start a second full run.

### Changed files (F0)

- **AE-3 What counts as changed (amended 2026-12-16).** F0 is, without repeats:
  1. with `--files a,b,c`: exactly those repo paths (git is not read for F0);
  2. with `--base <ref>` (without `--files`): the files of `git diff --name-only --diff-filter=d <ref>...HEAD`: what was committed since the merge base with `<ref>` and still exists; no uncommitted change, deleted file or untracked file (0.13.0);
  3. otherwise: the files of `git diff --name-only HEAD` plus the untracked files git does not ignore.

  An unknown `<ref>` stops the script with git's error and a non-zero exit before anything is written. An empty F0 selects nothing (AE-8).

### The walk

- **AE-4** Retired 2026-12-16: the selector no longer reads graphify; it reads the lists of AE-19.
- **AE-5 Importer walk and module closure (amended 2026-12-16: was a one-hop walk over the graphify graph; Q-AE12).**
  1. A source file (`.ts`, `.tsx`, `.mjs`, `.cjs`, `.js`) in no module is walked up its importers (`file-importers.json`): an importer inside a module adds that module and is not followed further; an importer in no module is followed. One visited set per walk; the walk stops after 2000 files.
  2. Every module the classification selects (AE-6) adds, transitively, every module that imports it (`module-deps.json` `usedBy`), each once. The flows of all these modules are the selected flows.
- **AE-19 Lists built from the repo (added 2026-12-16).** `node scripts/e2e-affected/build-lists.mjs` writes `modules.json` (each module's folder, app, tracked files and flows, from `docs/modules/MODULES.md` and the `FLOW.md` `modules:` lines), `flow-modules.json` (flow → its modules), `module-deps.json` (module → `uses` and `usedBy`, from relative imports, the tsconfig path aliases and `@abyss/form-commons`; imports from test files do not count), `file-importers.json` (file → the files that import it) and `package-users.json` (package → the files that import it) under `apps/e2e/affected/`. It exits 1 when the sources disagree (for example a flow names a module not in `MODULES.md`). It never touches `spec-flows.json`, `config-packages.json` or `answers.json`. Nothing runs it automatically: it is rerun after a change to the module map, a flow's `modules:` or the imports.

### Files to specs

- **AE-6 Classification order, first match decides (amended 2026-12-16: was a rule table with app scopes).** With `--base` or `--files` (0.13.0), a source file of F0 that is not a test file does not go through this order: it selects the specs that ran it in `spec-source-files.json` (AE-25); one the map does not know and with no stored answer is printed as `UNMEASURED` and the script exits 2 with no selection written. For every other file of F0, and each file reached through a package (point 7), at most once:
  1. **Stored answer** in `answers.json` (AE-20): its `full`, `modules`, `specs` and `shells` are added; an `ignore` answer adds nothing.
  2. **Ignored:** a path under `docs/` or `.agent-state/`, or any `*.md` file: nothing.
  3. **Spec file** `apps/e2e/tests/*.e2e.spec.ts`: that spec; any other file under `apps/e2e/tests/`: nothing.
  4. **E2e fixtures and runner config:** `apps/e2e/src/**`, `apps/e2e/playwright.config*`, `apps/e2e/package.json`, `apps/e2e/tsconfig*`: the full suite.
  5. **Unit and integration tests** outside `apps/e2e` (`*.spec.*`, `*.test.*`, `*.fixture.*`, any `/test/` folder): nothing.
  6. **Module file** (a folder of `MODULES.md`, the most specific wins): that module's flows. A module that no flow names runs its own spec (`module:<path>` in `spec-flows.json`); a module answered `noE2e` in `answers.json` (key `module:<path>`) has no e2e spec by design and its tests run at tier 1; any other such module selects the full suite (Q-AE17).
  7. **Package manifest** `package.json`: each package whose declared version changed against the base (added, removed or re-pinned, in any dependency section) classifies every file that imports it (`package-users.json`, config files left out); a package nothing imports selects the full suite; a manifest with no dependency change is unknown (point 11).
  8. **Config file** whose name starts with a key of `config-packages.json` (for example `vite.config.ts` → `vite`, `tsconfig.json` → `typescript`): the users of that package, as in point 7.
  9. **Other source file:** the walk of AE-5 point 1; each module reached is taken as in point 6.
  10. **Shell:** nothing reached and the file is under `apps/cms-admin/` → flow `admin-shell`; under `apps/web/` → `web-shell`; under `packages/form-commons/` → both.
  11. **Unknown:** anything else: the full suite, and the file is listed with its reason for the user to answer in `answers.json`.

  The selection is the changed specs plus every spec whose `spec-flows.json` entry names a selected flow (AE-5 point 2) or shell; when any file selected the full suite or is unknown, every spec on disk. A changed participant of a channel in `apps/e2e/affected/hidden-channels.json` (two files that affect each other without an import) also classifies the other source participants and adds the channel's flows and specs (with `--base` or `--files`: its specs only); a `full` channel selects the full suite.

- **AE-7** Retired 2026-12-16: the config rule table and its shared-surface rows; their cases are now points 4 to 11 of AE-6, and a path that needs a fixed answer gets one in `answers.json` (AE-20).
- **AE-10** Retired 2026-12-16: effective apps by app tags. Specs carry no app or flow tags; which specs a flow covers is the spec-to-flow map (AE-21), and a frontend reaches a cms-api module's flows only through the flows that name both.
- **AE-20 Stored answers (added 2026-12-16).** `apps/e2e/affected/answers.json` maps a repo path to an answer: `{ "ignore": true, "note" }`, or any of `full`, `modules`, `specs`, `shells` (and `module:<path>` to `noE2e`, AE-6 point 6). It is checked before every other rule (AE-6 point 1) and is the only place a path gets a fixed result. Each entry's `note` names who decided it and when. The ignore list as of 2026-12-16 (user): the `Dockerfile` of cms-api, cms-admin and web; `apps/cms-api/src/main.ts`; the selector's own files (`scripts/e2e-affected/*.mjs` and every file of `apps/e2e/affected/`). The list has grown since; the file is the record. Review: Q-AE18.
- **AE-21 Spec-to-flow map (added 2026-12-16).** `apps/e2e/affected/spec-flows.json` is written by hand: each spec file names the flows it tests (a business flow of `flow-modules.json`, or `admin-shell` / `web-shell` for the shared UI of cms-admin and web outside the modules). Before selecting, the script checks it against `apps/e2e/tests/`: a spec on disk with no entry, an entry for a spec not on disk, or an unknown flow prints the errors and exits 1 with nothing selected or written. A new spec is added there in the same change. One entry per spec file (the count grows with the specs).

### Coverage map

- **AE-25 The coverage map and the changes that can alter it (added 2026-12-24, user: "thêm vào phần đánh giá này chứ mỗi lần chỉ có đổi logic mà đi chạy lại toàn bộ với kết quả không đổi so với trước đó thì quá phí hơn 3h để chạy"; earlier: "nếu không thay đổi import/export, chỉ đổi logic thì map đâu có đổi").**
  1. **The map.** `apps/e2e/affected/spec-source-files.json` holds, for each spec, the source files it executed in the coverage runs (`scripts/e2e-coverage/run-coverage.mjs`; the local record is `.e2e-coverage/by-spec.json`, not committed), the `apps/e2e/src` helpers it imports and its files in `spec-declared-files.json`; `noSpec`, the source files no spec ran; `_fileHashes`, the sha256 of each source file and each spec file when the map was built; `_fileImports`, the runtime import targets of each source file then (repo paths only: `import type` and `export type` leave no code and are left out, packages outside the repo are left out, `export ... from` and `import()` count). Only `scripts/e2e-coverage/spec-source.mjs` (build mode) writes it (not met: the older `scripts/e2e-affected/build-spec-source.mjs`, still in the repo, writes the same path in another shape and must not be run). With `--base` or `--files`, the selector takes the specs of a changed source file from this map (0.13.0).
  2. **Map factor**, a change that can alter the map (only these need a coverage run):
     a. `new`: a source file the map does not know;
     b. `imports`: a source file whose runtime import targets gained a repo file that is not yet listed under every spec that runs the importer;
     c. `spec`: a spec file (`apps/e2e/tests/*.e2e.spec.ts`) added or changed since the map was built.
  3. **No factor** (no coverage run, no map edit): `logic-only`, a change inside a file with the same runtime import targets (logic, values, copy text, new, renamed or removed exports; an export name does not decide which file runs, the import of it does); `removed`, a file deleted, and `fewer-imports`, a file that only lost import targets (the map then names a file a spec may no longer run: the selection grows, it never shrinks, D26); a test file outside `apps/e2e`. A logic-only file keeps its stored hash until the next build (AE-26 point 4).
  4. **Related specs of a factor** (the specs "được đánh giá là có quan hệ với thay đổi"): `new`: the specs that name the file in `spec-declared-files.json`, or the `specs` of its `answers.json` answer (`ignore`: none; `full`: every spec, so the run waits for the user, AE-26 point 3); `imports`: the specs that name the gained target there, else the specs that run the importer and do not list the target yet; `spec`: the spec itself. The entry is written by whoever makes the change, in the same change (`AGENTS-SETUP.md` "Test map procedure"). A `new` file with neither entry is `unjudged`.
  5. **Baseline of a file `_fileImports` does not hold** (maps built before 2026-12-24): the version of the file in its git history whose sha256 equals its `_fileHashes` entry; when none is found, every current target counts as gained (point 2 b, wider when unsure). A spec file `_fileHashes` does not hold is `spec` when git shows it added or changed since the commit that last wrote the map.
- **AE-26 The map check and the coverage run (added 2026-12-24, user: "chỉ nên chạy coverage khi có tác nhân có thể làm thay đổi sơ đồ map và chỉ chạy những spec được đánh giá là có quan hệ với thay đổi và những spec liên quan để chức năng đang làm").**
  1. **Check.** `node scripts/e2e-coverage/spec-source.mjs --check [--specs a,b]` prints one line per file that differs from the map, with its kind (AE-25 points 2 and 3) and, for a factor, its related specs; then its last line: `no coverage run needed` (exit 0), or `coverage run: <run set>` followed by the two commands of point 3 (exit 1). An `unjudged` file is listed with `judge it in spec-declared-files.json or answers.json`, and no run set is printed until every file is judged (exit 1). The check writes nothing.
  2. **Run set**, only when at least one factor exists: the related specs of every factor, plus the specs of the feature in progress: the `spec` factors and the specs passed with `--specs` (qc passes the focus specs of the checkpoint's gate row). Without a factor nothing runs, whatever `--specs` holds.
  3. **Who runs it.** qc, at the phase checkpoint, on the dev stack started with `E2E_COVERAGE=1`: `node scripts/e2e-coverage/run-coverage.mjs <run set>`, then `node scripts/e2e-coverage/spec-source.mjs` (build); the rebuilt map is committed with the phase. A run set of more than twice `test_tiers.focus_specs_max` specs, or one that holds every spec, waits for the user's yes (Q-AE21). A coverage run of every spec is started only by the user, by hand (AE-18 point 2).
  4. **Record.** The build stores the new `_fileHashes` and `_fileImports` of every file, the logic-only ones included, so a skipped run leaves nothing to redo; `run-coverage.mjs` replaces in `by-spec.json` only the specs it ran, and the map keeps the others from earlier runs. The build stops with exit 1 and writes nothing when `by-spec.json` lacks a spec on disk, so a partial local record never drops a spec from the map. Until the build, a skipped run shows only as the check's `logic-only` and `removed` lines.
  5. The pre-commit hook runs the check and only warns (`.husky/pre-commit`); its warning names the run set or the unjudged files, as the check prints them.
- **AE-27 A large run set is judged by the planner (added 2026-12-30, user, repo rule for every coverage run: "nếu số spec chọn >= 35 thì bắt buộc phải đưa planner xác định đúng số lượng ... chứ không phải mù quáng có đổi import là chạy").**
  1. **When.** The run set of AE-26 point 2 holds 35 specs or more, or every spec (an `answers.json` `full` answer). Such a set is never run as printed, and no spec is kept in it only because it runs a file whose imports changed.
  2. **Four questions**, answered by the planner for each factor file (AE-25 point 2) that brings specs into the set:
     a. **Flow:** does the change touch a flow, that is a step, screen, endpoint or response of a flow (its `FLOW.md`)? Only specs of the touched flows (`spec-flows.json`, AE-21) can stay.
     b. **Import:** does it add an import, and does that import change what the existing callers run? A gained target reached only by a new path (a new registry entry, a new field type, a branch only new data takes) keeps only the specs that take that path; a target every existing call runs (module-level code, a wrapper around an existing render or handler) keeps the specs that run the importer.
     c. **Logic only:** is it only a logic change, with the same runtime imports? Then it is no factor (AE-25 point 3) and brings no spec.
     d. **Map:** does it change the coverage map, that is, will a spec run a file its map entry does not list yet? Only those specs can stay.

     A spec stays when the answers keep it; the `spec` factors and the specs passed with `--specs` stay as AE-26 point 2 says.

  3. **Record.** The judgement is stored with the coverage data: per factor file, the gained targets it was made for, the four answers, the specs kept (none is a valid answer), the count `<kept> of <printed>`, the date and `planner`; it is `_judgements.<factor file>` in `spec-declared-files.json`, of which the check reads `gained` and `specs` (Q-AE24). It applies only while that file's gained targets are the same; a later change of them needs a new judgement. A kept spec that runs the gained target is also named under it in `spec-declared-files.json`, so the map and the next check agree.
  4. **Check.** A run set of 35 or more whose specs are not all judged prints `planner judgement needed (AE-27)` with the factor files to judge and their printed count, no run commands, exit 1; the pre-commit warning (AE-26 point 5) names them. A judged factor brings only its kept specs. A judged set still over the limit of AE-26 point 3 waits for the user's yes, with the planner's count and reasons.

### Output

- **AE-8 Summary (amended 2026-12-16).** The script prints the modules selected, the modules affected (with importers, AE-5), the shells, the flows, one reason line per decision (for example `<file>: module <m> has no flow ... -> full suite`, `<file>: answered earlier (answers.json)`), the unknown files with their reason and the hint to answer them in `answers.json`, then `specs selected: <n> of <total>` (with `(full suite)` when a rule or answer set it; unknown files alone select every spec without the label) and the path of `selected.txt`. An empty selection writes an empty `selected.txt`.
- **AE-9 Script, not agent.** Every step from F0 to the spec list is done by the script, deterministic for the same tree and lists, with no network, no LLM call and no stack; it writes only `selected.txt`. Agents run it and copy its output, never redo or prune it.

### Runner

- **AE-22 One project, one worker, file order (added 2026-12-16, user; commit 8294e0be).** `apps/e2e/playwright.config.ts` has one project, `chromium`, `workers: 1`, `fullyParallel: false`; spec selection happens outside Playwright (no tags, projects, groups or worker variables for it). `scripts/e2e-spec.sh` checks the kept stack (`E2E_STACK=dev|smoke`, else the one whose vars file exists; both present stops with a message) and its health, ensures the baseline snapshot (`scripts/e2e-snapshot.sh ensure`), prints how many spec files and tests will run, then:
  1. **Spec paths or any other arguments:** one `playwright test` run with the arguments (no argument: every spec, sorted). It runs on the dev or the smoke stack alike; no cms-api restart is needed (AE-23).

  There is no flaky list, retry pass or `--retest` (AE-13 to AE-17 retired).

- **AE-23 Isolated specs from a baseline (added 2026-12-17, user; decisions in ADR 0037).** A spec declares its setup once at the top of the file with `declareSpecSetup({ limited })` (`apps/e2e/src/SpecSetup.fixture.ts`). Its `beforeAll` restores the baseline snapshot and, with `limited: true`, resets the API's rate-limit counters, role and account versions and 2FA challenge counters (`POST /test-support/rate-limits/reset`, served only when the API config has `rateLimit.resetEnabled`: a non-production stack with `ALLOW_LOGIN_RATE_LIMIT_OVERRIDE=smoke`). Data a test creates is registered with `ownData(scope, cleanup)`: scope `test` is removed after the test (also on failure), scope `spec` after the file. The baseline (`<db>_run_snapshot`, plus the dev stack's media folder) is taken once, after the stack is seeded: `scripts/dev-stack.sh start` and `scripts/smoke.sh` (with `SMOKE_KEEP` or `SMOKE_E2E`); `scripts/e2e-spec.sh` takes it only when it is missing. A spec that declares no setup runs on whatever the previous spec left, so every `*.e2e.spec.ts` in `apps/e2e/tests` declares one.
- **AE-24 Locale files belong to the screens' modules (added 2026-12-17).** A locale file `config/locales/en/<Screen>.ts` lies outside every module folder, so `build-lists.mjs` lists it in the `files` of each module that reads its screen: a module file calling `useScreenText('<screen>')`, `loadScreenText('<screen>')` or `ScreenText<'<screen>'>`, or the module of a view whose `textScreens` lists the screen in `Views.registry.ts`. The selector maps such a file to every module that lists it. `Common.ts`, the locale `index.ts` files and `CopySnapshot.fixture.ts` are read by all screens or are test support and stay outside any module. Shared code outside the module folders (API clients, constants, helpers) is listed in the `files` of each module it reaches through its importers. A file reached only by injection (the admin axios client, passed to the feature API factories) is named in `answers.json` with `modules`. A file that reaches no module is app shell code and goes to the shell specs. A web route page (`apps/web/src/app/**/page.tsx`) only wires the views it renders: `answers.json` names those modules (`modules`), so its flows and specs come from them. The layouts stay on `web-shell`. A web BFF route (`apps/web/src/app/api/**/route.ts`) names the specs that call it over HTTP in `answers.json` (`specs`).
- **AE-12** Retired 2026-12-16: untagged specs. Every spec has an entry in the spec-to-flow map (AE-21).
- **AE-13 to AE-17** Retired 2026-12-16: the flaky-warning list, its pass, the retest rounds, the worker measurement and the parallel hygiene rules belonged to the parallel runs, removed in commit 8294e0be (AE-22). The ADRs that described the removed mechanism (0033, 0034, 0036) were deleted on 2026-12-16 and recreated on 2026-12-17 in `docs/adr` as superseded records.

## Acceptance

Criteria marked **(static)** are checked by reading files or `grep`. Criteria marked **(select)** run `node scripts/e2e-affected/select.mjs --files <paths>` (or `--base <ref>` on a scratch change, reverted after) without `--run`; they need no stack. A source file given with either option is selected by the coverage map (AE-6), so the criteria about modules, the walk and config files (2, 3, 6, 7, 18, 29, 30, and the `playwright.config.ts` case of 4) hold for a scratch change run with neither option. Criteria marked **(live stack)** need a kept dev or smoke stack. Criteria marked **(map)** run `node scripts/e2e-coverage/spec-source.mjs --check` in a scratch copy of the tree (a scratch change, reverted after); they need no stack. Criteria marked **(checklist)** are checked on the checklists or skill texts named. Retired criteria keep their number.

1. **(select)** Only Markdown or `docs/` files: `specs selected: 0 of <total>`, empty `selected.txt`; with `--run`, `nothing to run` and exit 0.
2. **(select)** A file in `apps/cms-api/src/modules/backups`: `modules affected` equals `backups` plus its transitive `usedBy` in `module-deps.json`, and the specs are exactly those whose `spec-flows.json` entry names a flow of those modules.
3. **(select)** A file in `apps/e2e/src` (for example `apps/e2e/src/Mailpit.client.ts`): the full suite, reason `e2e fixture or runner config`.
4. **(select)** `docker-compose.smoke.yml`: listed under `UNKNOWN files`, full suite (`pnpm-lock.yaml` now has a stored `ignore` answer); `apps/e2e/playwright.config.ts`: full suite (AE-6 point 4).
5. **(select)** `apps/web/Dockerfile`: `answered earlier (answers.json)`, 0 specs.
6. **(select)** A new untracked file in a module folder, with neither `--base` nor `--files`: it is in F0 and the module's flow specs are selected.
7. **(select)** A file of a module that another module imports, which a third imports: all three modules are under `modules affected` (transitive, AE-5 point 2), each once.
8. Retired 2026-12-16 with AE-4 (graphify).
9. **(select)** No change against the base: 0 specs.
10. **(select)** `scripts/e2e-affected/select.mjs` or a file of `apps/e2e/affected/`: `answered earlier (answers.json)`, 0 specs.
11. **(live stack)** `pnpm e2e` and `SMOKE_E2E=1 pnpm smoke` run every spec (AE-1).
12. Retired 2026-12-16 with AE-10.
13. Retired 2026-12-16 with AE-7 (contract row); a contract file is covered by criterion 18.
14. Retired 2026-12-16 with AE-7 (GraphQL schema row).
15. **(checklist)** The feature checklist holds the row `Feature e2e run green on the full stack (effective scope)` as AE-11 point 2 says. Not met while Q-AE20 is open. Not implemented: no checklist or skill holds such a row, and AE-11 point 2 with criterion 27 now rules out a full run.
16. Retired 2026-12-16 with AE-10.
17. Retired 2026-12-16 with AE-7.
18. **(select)** A file of a module that no flow names: its own spec (reason `module ... has no flow; its own spec ...`); a module answered `noE2e` (for example `apps/cms-api/src/contract`): no spec, reason `has no e2e spec by design`; any other: full suite, reason `module ... has no flow and no own spec`.
19. Retired 2026-12-16 with AE-12.
20. to 24. Retired 2026-12-16 with AE-13 to AE-17.
21. Retired 2026-12-16 with AE-17 (no `waitForTimeout` lint rule exists).
22. Retired 2026-12-16 (parallel measurement in `apps/e2e/README.md`).
23. **(checklist)** The feature checklist runs tiers 1 and 2 only; the full suite is never a checklist row (AE-11 point 2, AE-18), and no text offers a release run, a periodic run or a CI or scheduled e2e job.
24. **(select)** An `apps/cms-api/package.json` with one re-pinned dependency (the cms-admin, web and e2e manifests have stored answers): a reason line `package <name> -> <n> importing files` and those files classified; a `package.json` change with no dependency change: listed as unknown, full suite.
25. **(select)** `apps/cms-admin/vite.config.ts` has a stored `full` answer: full suite (no `config of vite` reason); `apps/web/tsconfig.json`: reason `config of typescript`, `typescript` has no importers, full suite.
26. **(select)** A source file in no module that `file-importers.json` links to a module file: reason `not in a module, reached <module> through its importers`.
27. **(select)** `apps/cms-admin/index.html`: shell `admin-shell` and only the specs naming `admin-shell` (plus nothing else); an `apps/web/` non-source file in no module: `web-shell`.
28. **(select)** A path no rule places (for example `scripts/e2e-spec.sh`): listed under `UNKNOWN files` with the `answers.json` hint, full suite.
29. **(select)** A unit test file outside `apps/e2e` (for example under `apps/cms-api/test/`): 0 specs.
30. **(select)** A spec added on disk without a `spec-flows.json` entry, or an entry naming an unknown flow: the error is printed, exit 1, `selected.txt` unchanged.
31. **(select)** `--base no-such-ref`: git's error, non-zero exit, `selected.txt` unchanged.
32. **(static)** `playwright.config.ts` has one project `chromium`, `workers: 1`, `fullyParallel: false`; no `@serial` or `@group-` tag in `apps/e2e/tests`; no `E2E_WORKERS`, `SPEC_GROUPS`, `flaky-warning.json` or `--retest` in `apps/e2e` or `scripts/`.
33. Retired with the per-spec cms-api restart (AE-23).
34. **(live stack)** `pnpm e2e:spec` runs one Playwright run on the dev and the smoke stack alike, with no cms-api restart (AE-22, AE-23).
35. **(live stack)** `pnpm e2e:affected --base <ref>` prints the selection, writes `selected.txt` and runs it through `scripts/e2e-spec.sh` (AE-2).
36. **(map)** Each case below is a scratch change on a map with no factor, reverted after; `node scripts/e2e-coverage/spec-source.mjs --check` prints: a changed value in `apps/cms-admin/src/features/content/Content.constants.ts` (or a new export there): `logic-only`, `no coverage run needed`, exit 0; an import removed from a source file: `fewer-imports`, exit 0; a deleted source file: `removed`, exit 0 (AE-25 point 3).
37. **(map)** A new source file named under spec `<S>` in `spec-declared-files.json` and imported by an existing file: `new` with related `<S>`, the importer as `imports` with related `<S>`, last line `coverage run: <S>`, exit 1; the same new file with no entry: `unjudged`, no run set, exit 1 (AE-25 points 2 and 4, AE-26 point 1).
38. **(map)** A changed spec file `<T>` with no other change: `spec`, `coverage run: <T>`; with `--specs <F1>,<F2>` added: `coverage run:` with `<T>`, `<F1>` and `<F2>`, sorted and separated by spaces; `--specs <F1>` on a tree with only logic-only changes: `no coverage run needed` (AE-26 point 2).
39. **(map)** A file whose `_fileImports` entry is removed by hand and whose stored hash matches a committed version: its kind is the same as with the entry (AE-25 point 5); with a stored hash no version matches: `imports`, every current target gained.
40. **(map)** `spec-source.mjs` (build) with a `by-spec.json` that lacks one spec on disk: exit 1, the missing spec named, `spec-source-files.json` unchanged; with a complete record: the map holds `_fileImports` for every source file and `--check` then prints `no coverage run needed` (AE-26 point 4).
41. **(static)** One import reader: the runtime import targets of a file are computed in one place, used by `build-lists.mjs` and `spec-source.mjs`; neither keeps its own import pattern.
42. **(checklist)** No checklist row, agent text or convention asks for a coverage run of every spec; a row that checks the map passes on `no coverage run needed`, or on a run of exactly the run set the check printed followed by the build (AE-26 point 3).
43. **(map)** A scratch import added to a file that 35 or more specs run, with no judgement and no `spec-declared-files.json` entry for the gained target: `imports`, then `planner judgement needed (AE-27)` naming the file and its printed count, no `coverage run:` commands, exit 1 (AE-27 points 1 and 4).
44. **(map)** The same change with a judgement record for that file and its gained targets keeping specs `<K1>`, `<K2>`: `coverage run: <K1> <K2>` plus the `spec` factors and `--specs`; a judgement keeping none and no other factor: `no coverage run needed`; the judgement left in place after a second gained target is added: `planner judgement needed (AE-27)` again (AE-27 point 3).
45. **(checklist)** Every coverage run of 35 or more specs in a checklist `Note` or report names the planner's judgement (`<kept> of <printed>`) and, over the AE-26 point 3 limit, the user's yes (AE-27).

## Decisions

**D26 Affected e2e selection (added 2026-11-28, user request; amended 2026-12-16: built as the selector of AE-2 to AE-9 and AE-19 to AE-21).** Which e2e specs a change needs is computed by one script (`scripts/e2e-affected/select.mjs`) from data under `apps/e2e/affected/`; agents run it and copy its output, they never redo its steps.

- Mapping is by module first (AE-6): a file's module, the modules that import it (AE-5), their flows, then the specs the hand-written map names for those flows (AE-21). Module and flow data are built from `MODULES.md` and the `FLOW.md` `modules:` lines (AE-19), never copied by hand into the script.
- Uncertain means wider: an unknown path, a module no flow names, a package nothing imports and a change to the e2e fixtures select the full suite (amended 2026-12-16: was "never the full suite"). A path that should not widen gets a stored answer (AE-20), decided by the user.
- Specs carry no tags for selection or grouping; the runner runs one worker in file order (AE-22) and each spec resets the rate limits it needs (AE-23). Retired 2026-12-16: the effective-apps rules, the shared-surface rule table, the untagged specs, the flaky-warning list and the parallel runs (AE-7, AE-10, AE-12 to AE-17; ADR 0036 superseded).
- Rejected 2026-12-16: selection by Playwright JS coverage (which spec executes which source file). Tried as a spike, not adopted. Reversed in 0.13.0: `--base` and `--files` select a source file by the coverage map (AE-25). The map gets a coverage run only for a change that can alter it, on the specs related to the change and the specs of the feature in progress (AE-26, 2026-12-24).
- Where the selection and the full suite are used: AE-11 and AE-18 (Q-AE20).

## Out of scope

- Selecting unit or integration tests: they run as today (`pnpm test`, the cms-api integration command).
- Browsers other than Chromium, sharding and parallel workers (AE-22).
- A CI job that runs e2e specs, a scheduled job, or a shared or remote machine for the full suite (AE-18 point 1).
- Changing how `pnpm smoke` builds or starts the stack.
- Building the lists automatically (AE-19 runs by hand).

## Answered questions

Answered by the user on 2026-11-28:

- **Q-AE1** The full suite stays the default of `pnpm e2e`, `pnpm e2e:spec` with no spec and `pnpm smoke`; the selector is a separate command (AE-1, AE-2).
- **Q-AE2** Without `--base` the base is the merge-base of `HEAD` and `develop`. Superseded 2026-12-16: without `--base` the selector takes the working tree against `HEAD` (AE-3).
- **Q-AE3** A diff whose files are all ignored runs nothing. Amended 2026-12-16: an empty or fully ignored F0 selects 0 specs (AE-3, AE-8).
- **Q-AE4** core-builder builds the selector, with the root `package.json` script line (D26). Amended 2026-12-16: it lives in `scripts/e2e-affected/`, its data in `apps/e2e/affected/`.
- **Q-AE5** The manager updates the `test-tiers` skill and the qc text so qc's test scope comes from the selector (D26). Open again as Q-AE20.

Answered by the user on 2026-12-16 ("có", feature audit-logs handoff "User request 2026-12-16"):

- **Q-AE6** The full suite is started by the user by hand, when they choose; no feature close or agent runs it (AE-11, AE-18, Q-AE10).
- **Q-AE7** Shared surfaces widen the scope and untagged specs always run. Superseded 2026-12-16: AE-7, AE-10 and AE-12 retired; widening is to the full suite (AE-6, D26).
- **Q-AE8** (retired 2026-12-16) The flaky list and its exit rule are removed with the parallel runs.
- **Q-AE9** (retired 2026-12-16) The worker count and the re-test rounds belonged to the parallel runs.

Answered by the user on 2026-12-16 (design e2e-full-suite-location):

- **Q-AE10** No periodic run, no release run and no feature-close run: the full suite runs only when the user starts it by hand (AE-18; 2026-12-17 "bỏ chạy full e2e lúc đóng feature").
- **Q-AE13** Full runs happen only on the developer machine; no CI job and no scheduled job (AE-18 point 1).
- **Q-AE14** No longer applies (no periodic run; AE-18 point 3).
- **Q-AE15** No longer applies (the feature-close run is the only one; AE-18 point 5).

Closed 2026-12-16 without a user answer:

- **Q-AE11** (retired with AE-15) Exit check of the flaky list.
- **Q-AE12** (closed by the built selector) One hop past the change's module: the selector walks importers to the first module and then takes every module that imports a selected module, transitively (AE-5). Reopen if one hop is still wanted.

## Open questions

- **Q-AE21 Size limit of a coverage run qc may start (AE-26 point 3).** Recommended: qc runs a run set of up to 16 specs (twice `test_tiers.focus_specs_max`, about the size of a gate set) without asking; a larger set or one that holds every spec waits for the user's yes. Trade-off: a lower limit asks more often; a higher one lets a phase spend an hour or more on coverage.
- **Q-AE22 Export names (AE-25 point 3).** The user asked "có thay đổi import/export không?". Recommended: only runtime import targets decide (with `export ... from` counted as an import); a new, renamed or removed export alone is `logic-only`, because the file runs or not by who imports it, and the importer that starts using an export shows its own change. Trade-off: counting export names too would mark every new constant in a shared constants file as a factor and bring back the run of every spec that loads it.
- **Q-AE23 Selection of a logic-only change (AE-11 point 1).** The map check (AE-26) decides only when the map needs a coverage run. The gate selection still takes every spec that ran a changed file, so a value change in a shared constants file still selects most specs, and the gate row then waits for the feature's final run (`test-tiers`). Recommended: keep it so; a changed value can change any of those specs' results. Trade-off: narrowing it (for example to the specs of the feature) saves gate time but can miss a regression a full run by hand would show.
- **Q-AE24 Where the AE-27 judgement is stored (AE-27 point 3).** Recommended: a `_judgements` key in `apps/e2e/affected/spec-declared-files.json` (`<factor file> -> { gained, flow, import, logicOnly, map, specs, printed, date, by }`): that file is already the hand-written input of the map, and its `_` keys are not read as specs. Trade-off: a separate `coverage-judgements.json` keeps the declared file pure but adds a fourth hand-written file to the test map procedure.
- **Q-AE16 Rate limits beyond the reset list (checked 2026-12-16; smoke reset added 2026-12-16).** `PasswordReset` is the only spec that calls request-otp (`otp-request:ip` 5 per 15 min, `otp-request:email` 5 per hour; no dev-stack override), so it was added to `RATE_LIMITED_SPECS`; `HumanCheckGuard` avoids request-otp on purpose. The other real limiters are relaxed on the dev stack (`scripts/dev-stack.sh`) or the spec's 429 is mocked with `page.route` (AdminAuth, WebSession, Backups, SchemaBuilder). The same reset list and restart now apply on the smoke stack (full and release runs), so the shared budgets are reset between files there too. The restart and `RATE_LIMITED_SPECS` were later replaced by the reset route of AE-23. Checked on the smoke stack (2026-12-16): the first attempt failed with 429 because smoke.sh had already spent part of the otp-request:ip budget and the restart had not yet worked; after the fix, two more runs passed, each followed by a restart. Trade-off: each restart adds seconds.
- **Q-AE17 Modules with no flow (answered 2026-12-17, user: "module phải có flow, không có flow thì phải có spec của riêng nó"; option 1 chosen).** A module with no flow runs its own spec, named in `spec-flows.json` as `module:<path>`. Four backend and shared modules have no UI and no e2e spec: `apps/cms-api/src/infrastructure/logging`, `apps/cms-api/src/common`, `apps/cms-api/src/contract` and `packages/base-config/src`; they are answered `noE2e` in `answers.json` and their unit and integration tests run at tier 1. The admin status modules run `AdminHomeStatus`; the web not-found module runs `SiteHeaderNav`; the web home module runs `WebHome` (new 2026-12-17). Any module with no flow and no own spec still selects the full suite.
- **Q-AE18 Review of the `answers.json` ignore list (AE-20).** Recommended: keep the selector's own files; keep the three Dockerfiles ignored only because the tier 3 stack checks build the images; keep `apps/cms-api/src/main.ts` only while the Bootstrap integration tests cover the startup pipeline; add a `note` naming that covering check to each entry. Also decide whether paths that fall to unknown today and have no e2e impact (`.claude/**` files that are not Markdown, `scripts/e2e-spec.sh`) get `ignore` answers. Trade-off: each ignore is a path no e2e run will ever see.
- **Q-AE19 `pnpm e2e:affected` always runs.** The root script line already holds `--run` (AE-2), so the selection alone needs `node scripts/e2e-affected/select.mjs`. Recommended: drop `--run` from the script line, so `pnpm e2e:affected --base <ref>` prints and `--run` runs (a `Chore` change of `package.json`). Trade-off: callers that expect it to run must add `--run`.
- **Q-AE20 AE-11 and AE-18 against the agent texts (resolved 2026-12-17).** Checkpoint gate sets use the selector (AE-11 point 1); `test-tiers` now says so. The full suite runs once per feature at close and at most once per qc session; a selector result of the full suite waits for the feature's final run. (Superseded for the feature close: no full run there, AE-11 point 2.)

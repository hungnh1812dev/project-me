---
flow: affected-e2e
replaces: 
summary: Runs only the Chromium e2e specs a change can affect, chosen by a script that walks the code graph from the changed files until no new file appears; the full suite stays the default and the fallback, and runs once at the end of each feature
---

# Affected e2e runs: spec

Part of the [project spec](../../../SPEC.md). Flow `affected-e2e`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Behaviour

A developer or qc runs `pnpm e2e:affected` against a kept stack. A script, not an agent, takes the changed files, walks the graphify code graph backwards (who imports them, then who imports those) until a round finds no new file, maps every file it found to the e2e specs that cover it, and runs only those specs on Chromium. Config-level changes widen the run to every spec of an app, or to the full suite, by one rule table. Whatever the script cannot decide runs the full suite. The full suite stays what `pnpm e2e` and `SMOKE_E2E=1 pnpm smoke` run, and it runs once at the end of each feature, after its last task, to catch what the affected runs missed (AE-11). The full decision is D26 in Decisions below.

## Requirements

New requirements of this flow go here with ids `AE-<n>`.

### Run modes

- **AE-1 Full suite is the default (2026-11-28, user request: "default run full test").** `pnpm e2e`, `pnpm e2e:spec` with no spec and `SMOKE_E2E=1 pnpm smoke` keep running every spec. An affected run happens only through `pnpm e2e:affected`. Every case AE-7 names runs the full suite.
- **AE-2 Command and options.** `pnpm e2e:affected [--base <git ref>] [--list]`. Without `--list` it prints the summary (AE-8) and runs the selected specs through `pnpm e2e:spec <spec paths>`, so the stack choice (`E2E_STACK`), the stack health check and the Chromium project are those of `pnpm e2e:spec`; a full-suite result runs `pnpm e2e:spec` with no spec. With `--list` it prints the summary and the spec paths (relative to `apps/e2e`, one per line) and runs nothing, so qc can copy them into the `Test scope` line of a checklist. The exit code of a run is Playwright's.
- **AE-11 One full-suite run at the end of each feature (2026-11-28, user request: "run the full test suite once after all tasks of the feature are done, so hidden bugs not covered by the affected runs are caught"; clarified the same day: "at the end of the feature only (after its last task), not after every task or phase ... before the feature checks").** Phase checkpoints keep their affected (scoped) runs, and no task or phase checkpoint runs the full suite. Once per feature, after its last task is committed and its last phase checkpoint has passed, and before the feature checks run, qc runs every spec once on the full stack of the feature's `HEAD`. A failed spec is fixed and re-checked by a re-test round that runs the failed specs plus `pnpm e2e:affected --base <commit of that run> --list` of the fix commits, never the whole suite a second time. The feature closes only when this run is green; its result is one row of the feature checklist.

### Changed files (F0)

- **AE-3 What counts as changed.** F0 is the union, without repeats, of: the files changed between the base and `HEAD` (renames give both the old and the new path; deleted files included), and the staged, unstaged and untracked files of the working tree (files git ignores excluded). The base is `--base`, else the merge-base of `HEAD` and `develop`. An unknown base stops the command with an error and runs nothing. An empty F0 runs the full suite (AE-1).

### The walk

- **AE-4 Graph is current first.** Before the walk the command runs `graphify update .`, so the graph holds the working tree, uncommitted and untracked files included. When `graphify` is not installed, the update fails or `graphify-out/graph.json` cannot be read, there is no walk: the scope is every spec of each app F0 touches (`test-tiers` "Missing commands": no code graph), and the summary says why.
- **AE-5 Recursive walk with one seen set.** The script reads `graphify-out/graph.json` and turns the edges `imports`, `imports_from`, `re_exports` and `dynamic_import` into file-level edges (each end is the `source_file` of its node). Round 1 finds F1, the files that import a file of F0; round n finds Fn, the files that import a file of F(n-1). One seen set covers F0 and every round, so a file enters the walk once however many paths reach it; the script removes repeats, never an agent. The walk stops when a round adds no new file, or when every spec is already selected. There is no depth limit. Each round's new files are mapped to specs as soon as the round ends (AE-6), and the summary shows each round's count of new files and new specs.

### Files to specs

- **AE-6 Mapping, first match decides**, for each file of F0 and of every round:
  1. A changed file (F0) that matches a row of the rule table (AE-7) takes that row's scope. A file found by the walk takes only a `none` row; `app` and `full` rows apply to changed files only (a config or entry file the walk reaches, such as a route table that imports every page, adds no scope).
  2. A spec file `apps/e2e/tests/*.e2e.spec.ts`: that spec.
  3. A file inside a module folder (`docs/modules/module-roots.txt`) whose module a flow names in its `FLOW.md` `modules:`: every spec tagged with one of those flows (`@<flow>`, ADR 0022 decision 3).
  4. A changed file in an app or package folder that rules 1 to 3 do not place (no module, or a module no flow names): nothing, when the walk from it reached a file that rule 2 or 3 places; otherwise every spec of its app (`@<app>`; a `packages/form-commons` file: every spec of `cms-admin` and `web`; an unplaced `apps/e2e` file whose walk reaches no placed file: the full suite (no `@e2e` tag exists)).
  5. Any other file found by the walk (an app entry or route file, a unit test): nothing.

  A cms-api file also adds the cms-admin and web specs it reaches (AE-10). The scope is the union of what every file adds. An app scope adds every spec tagged `@<app>`; a full scope is the whole suite.
- **AE-7 Config rule table (2026-11-28, user request: "config-level changes test by app scope or full, by their reach").** Rows are checked top to bottom; the first match decides. Paths are from the repo root; `<app>` is `cms-api`, `cms-admin` or `web`.

  | # | Changed path | Scope |
  |---|---|---|
  | 1 | The selector's own files in `apps/e2e/src` and the `e2e:affected` script line of the root `package.json` | full |
  | 2 | `**/*.md`, `docs/**`, `.claude/**`, `.agent-state/**`, `tasks/**`, `graphify-out/**`, `demo/**`, `.github/**`, `.husky/**`, `LICENSE`, `NOTICE`, `abyssdev.code-workspace`, `**/.env.example` | none |
  | 3 | Lint and format config: `**/eslint.config.*`, `**/oxlint.config.*`, `**/.prettierrc*`, `.prettierignore`, `packages/base-config/**` | none |
  | 4 | Unit and integration tests: `apps/{cms-api,cms-admin,web}/test/**`, `packages/*/test/**`, `**/*.test.ts(x)` and `apps/cms-api/**/*.spec.ts` outside `apps/e2e/tests`, `**/vitest.config.*`, `apps/cms-api/jest.config.*` | none |
  | 5 | Release and registry scripts: `scripts/release*`, `scripts/local-registry-push*`, `scripts/lib/demo-seed.sh` | none |
  | 6 | Workspace and build: root `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json`, `.nvmrc`, `.dockerignore` | full |
  | 7 | Stacks: `docker-compose.*.yml`, `scripts/smoke*`, `scripts/smoke/**`, `scripts/stack/**`, `scripts/db/**`, `scripts/lib/stack-seed.sh`, `scripts/lib/expected-output.sh`, `scripts/dev-stack.sh`, `scripts/e2e-spec.sh` | full |
  | 8 | The e2e runner: `apps/e2e/playwright.config.ts`, `apps/e2e/package.json`, `apps/e2e/tsconfig.json` | full |
  | 9 | An app's image and build config: `apps/<app>/Dockerfile`, `apps/<app>/package.json`, `apps/<app>/tsconfig*.json`, `apps/<app>/*.config.*` (Vite, Next, Nest, Prisma, PostCSS), `apps/web/turbo.json`, `apps/cms-admin/nginx*`, `apps/cms-admin/index.html`, `apps/<app>/public/**` | app `<app>` |
  | 10 | cms-api files the frontends mirror (AE-10): `apps/cms-api/content/public-constants.json`; `apps/cms-api/content/schema.graphql` | `public-constants.json`: app `cms-api`, app `cms-admin` and app `web`; `schema.graphql`: app `cms-api` and app `web` |
  | 11 | cms-api config, data and runtime folders: `apps/cms-api/src/config/**` (the env schema), `apps/cms-api/prisma/**`, `apps/cms-api/src/generated/**`, `apps/cms-api/content/**`, `apps/cms-api/backup/**` | app `cms-api` |
  | 12 | form-commons build: `packages/form-commons/package.json`, `packages/form-commons/*.config.*`, `packages/form-commons/components.json`, `packages/form-commons/src/styles/**` | app `cms-admin` and app `web` |
  | 13 | Any other file under `apps/` or `packages/` | rules 2 to 4 of AE-6, then AE-10 |
  | 14 | Any other file | full |

  A new path rule is one new row in this table and in the script's rule table, nothing else (D26).
- **AE-10 cms-api changes reach cms-admin and web (2026-11-28, user request: "if a changed file in the api app affects admin or web, add those tests to the list too").** cms-admin and web use cms-api over HTTP and mirror some of its files, so no import edge links them, and the walk alone never crosses from cms-api into them. For every cms-api file the scope holds (changed, or found by the walk), the selector also adds the cms-admin and web specs that file reaches, and the summary prints one line per reach (`<file> -> cms-admin | web (<reason>)`):
  1. **Through a flow.** When a flow of the file's module (AE-6 rule 3) also names a cms-admin or web module in its `FLOW.md` `modules:`, every spec tagged with that flow is added, whatever its app tags; the flow's specs are never narrowed to the ones tagged `@cms-api`.
  2. **Through mirrored constants.** When the file is a cms-api constants file (`*.constants.ts`) and the walk from it reaches the public constants module (`apps/cms-api/src/contract`), or the file is `apps/cms-api/content/public-constants.json` (rule 10 of AE-7), every spec tagged `@cms-admin` or `@web` is added: both apps keep copies of these constants.
  3. **Through the GraphQL schema.** When the file is `apps/cms-api/content/schema.graphql` (rule 10), or the walk from it reaches the `graphql` module (`apps/cms-api/src/modules/graphql`), every spec tagged `@web` is added: the web page queries are written against that schema.
  4. **Through the whole server.** An app scope `cms-api` (AE-6 rule 4, AE-7 rules 9 to 11) is every spec tagged `@cms-api`, which by ADR 0022 decision 3 includes each cms-admin and web spec that sends a request to cms-api through a page.

  A cms-api change that reaches cms-admin or web by none of these adds no spec of theirs.

### Output

- **AE-8 Short summary.** The command prints at most about 20 lines: the base commit, the F0 count, one line per round (`F<n>: <new files> files, <new specs> specs`), the scope kind (`full`, `apps <list>`, `flows <list>`) with one line per widening (`<file> -> app <app> | full (rule <row>)`), and `specs <n> of <total>`. Spec paths are printed only with `--list`. When every file of F0 takes a `none` row, it prints `scope empty: <reason>`, exits 0 and runs nothing.
- **AE-9 Script, not agent.** Every step from F0 to the spec list is done by the script, deterministic for the same tree and graph, with no network and no LLM call; after the graph update it takes under 10 s on this repo.

## Acceptance

Criteria 1 to 14 run on a scratch change (reverted after) with `pnpm e2e:affected --list`, or in `pnpm --filter @abyss/e2e test:unit` on a fixture graph. Criterion 15 is checked on the feature checklist before the feature close.

1. Only Markdown changed: `scope empty`, nothing runs, exit 0.
2. A changed file in `apps/cms-api/src/modules/backups`: the specs tagged `@backups` or `@security-audit` (the module's flows), plus the specs of the flows of every module whose files import it, and no other spec.
3. A changed shared e2e file (for example `apps/e2e/src/Mailpit.client.ts`): exactly the specs that import it, directly or through another `apps/e2e/src` file.
4. A changed `pnpm-lock.yaml`, `docker-compose.smoke.yml` or `apps/e2e/playwright.config.ts`: full suite, with the rule row in the summary.
5. A changed `apps/web/Dockerfile`: every spec tagged `@web` and no other.
6. A new untracked file in a module folder that a changed file imports: it is in F0, and the module's flow specs are selected.
7. A fixture graph where one file is reachable by two paths: it is counted once; the sum of the round counts equals the seen set size minus F0; the walk ends on the first round that adds no file.
8. `graphify-out/graph.json` moved away: no walk; every spec of each app F0 touches, and the summary names the reason.
9. No change at all against the base: full suite.
10. A change to one of the selector's own files: full suite (rule 1).
11. `pnpm e2e` and `SMOKE_E2E=1 pnpm smoke` still run every spec (AE-1).
12. A changed file in `apps/cms-api/src/modules/media`: the list holds the cms-admin specs tagged `@media` (the flow also names cms-admin media modules), and the summary prints the `-> cms-admin (flow media)` line (AE-10 point 1).
13. A changed `apps/cms-api/content/public-constants.json`, or a changed cms-api constants file that the contract module imports: every spec tagged `@cms-admin` or `@web` (AE-10 point 2).
14. A changed `apps/cms-api/content/schema.graphql`: every spec tagged `@web` plus every spec tagged `@cms-api` (AE-7 rule 10, AE-10 point 3).
15. The feature checklist of each feature closed from now on holds one row `Full e2e suite green on the full stack (final run)` (`T3 cli`, qc) that ran after the feature's last task and last phase checkpoint and before every other feature-check row, with a `Note` naming the commit and `specs <n> of <n>`; no task and no phase checkpoint of the feature holds a full-suite row; a fix after a failed final run is re-checked with the failed specs plus the affected scope of the fix commits (AE-11).

## Decisions

**D26 Affected e2e selection (added 2026-11-28, user request; SPEC `affected-e2e`).** Which e2e specs a change needs is computed by one script owned by the e2e support module (`apps/e2e/src`), the module that already owns the spec tags (ADR 0022 decision 3); agents run it and copy its output, they never redo its steps.

- The walk is file level over graphify's import edges (AE-5): e2e specs reach app code only through `apps/e2e/src/Apps.contract.ts` and through HTTP, so a symbol-level walk would add cost without finding the specs; flows (AE-6 rule 3) carry a change across apps and across HTTP.
- Path rules live in one ordered rule table (AE-7) read top to bottom; a new kind of config file is one row. The mapping from modules to flows is read from the `FLOW.md` `modules:` lines and from `docs/modules/module-roots.txt`, never copied into the script.
- Uncertain means wider, never narrower: an unknown path runs the full suite, a missing graph runs whole apps, a changed file the walk cannot place runs its app.
- A cms-api change crosses into cms-admin and web by the four reaches of AE-10 (flows, mirrored constants, GraphQL schema, whole server), never by guessing.
- Built by core-builder in `apps/e2e/src` (Q-AE4). Once built, the qc test scope of a scoped run (ADR 0022 decision 2, `test-tiers` "Scoped runs and carried results") is the output of `pnpm e2e:affected --base <feature base> --list`; the planner amends ADR 0022 in the plan, and the manager updates the skill and qc text at the feature close (Q-AE5).
- The affected runs are the fast guard at each phase checkpoint, and one full-suite run at the feature end (AE-11) is the net for what the walk cannot see (a link no import edge, flow or tag shows). This replaces the ADR 0022 amendment of 2026-11-12 ("no final run"); its fixes still never re-run the whole suite (ADR 0022 decision 5).

## Out of scope

- Selecting unit or integration tests: they run as today (`pnpm test`, the cms-api integration command).
- Browsers other than Chromium, and test sharding.
- A CI job that runs affected specs.
- Changing how `pnpm smoke` builds or starts the stack.

## Answered questions

Answered by the user on 2026-11-28:

- **Q-AE1** The full suite stays the default: `pnpm e2e`, `pnpm e2e:spec` with no spec and `pnpm smoke` are unchanged; `pnpm e2e:affected` is opt-in (AE-1).
- **Q-AE2** Without `--base` the base is the merge-base of `HEAD` and `develop` (AE-3).
- **Q-AE3** A diff whose files all take a `none` row runs nothing and prints `scope empty` (AE-8); a diff with no file at all still runs the full suite (AE-3).
- **Q-AE4** core-builder builds the selector in `apps/e2e/src` (D26), with the root `package.json` script line.
- **Q-AE5** The manager updates the `test-tiers` skill and the qc text at the feature close, so qc's test scope becomes the command's output (D26).

## Open questions

None.

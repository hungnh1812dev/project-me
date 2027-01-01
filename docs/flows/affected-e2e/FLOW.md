---
flow: affected-e2e
modules: apps/e2e/src
---

# Affected e2e runs: flow

Part of the [project spec](../../../SPEC.md). Flow `affected-e2e`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Actors

- **Developer or qc**: runs `node scripts/e2e-affected/select.mjs` to print the selection (AE-2), or `pnpm e2e:affected` to print it and run it on a kept dev or smoke stack (AE-2). qc takes the scope of a phase gate set from the selection (AE-11).
- **Selector script** (`scripts/e2e-affected/select.mjs`): computes the spec list from the lists below; no agent repeats its steps (AE-9).
- **Lists builder** (`scripts/e2e-affected/build-lists.mjs`): writes the module, flow, import and package lists the selector reads (AE-19). Run it again after a module, flow or import change.
- **Map check** (`scripts/e2e-coverage/spec-source.mjs --check`): tells which changes can alter the coverage map and which specs a coverage run needs (AE-25, AE-26); the build mode of the same script writes the map after a coverage run.
- **Playwright** through `scripts/e2e-spec.sh`: runs the list on Chromium with one worker in file order; each spec that declares its setup starts from the baseline snapshot (AE-23).

The steps below are one selection run (a phase checkpoint or a re-test round). The full suite is not part of any run: the user starts it by hand (AE-18), as "Full-suite run" below.

## Steps

1. The selector collects F0 (AE-3): the paths of `--files`, or the commits since `--base <ref>`, or the diff against `HEAD` plus untracked files.
2. Each F0 file is looked up in `answers.json` (AE-20): an answered file adds what its answer names; an ignored file adds nothing (AE-6 points 1 and 2). With `--base` or `--files`, a source file instead selects the specs that ran it (`spec-source-files.json`); one the map does not know and with no answer stops the script (exit 2, nothing written), so steps 3 to 5 then cover only the other files.
3. Each remaining file is classified by the first matching rule (AE-6 points 3 to 11): spec file, e2e fixtures or runner config (full suite), unit tests (nothing), module file (its flows; a module no flow names selects the full suite), package manifest and config files (the packages' users), other source file (the walk), shell (`admin-shell`, `web-shell`), unknown (full suite, listed for the user).
4. The walk (AE-5) follows importers of each file outside a module until it reaches a module file, stopping after 2000 files; each module the classification selects adds, transitively, the modules that import it.
5. The specs are the changed specs plus every spec whose `spec-flows.json` entry (AE-21) names a selected flow or shell. A spec not in the map is an error, and the map is checked against the spec files on disk.
6. The selector prints the summary (AE-8) and writes `apps/e2e/affected/selected.txt` (AE-2). Without `--run` it stops here. With `--run`, a selection of every spec runs every spec.
7. With `--run` it runs `bash scripts/e2e-spec.sh <specs>` (AE-22). Failed tests are reported as they are; there is no flaky pass (AE-13 to AE-17 retired).

```mermaid
flowchart TD
  F0[F0: --files, commits since --base, or HEAD diff + untracked] --> MODE{--files or --base, and a source file?}
  MODE -->|yes, in the coverage map| SPECS
  MODE -->|yes, unknown and unanswered| STOP[UNMEASURED: exit 2, nothing written]
  MODE -->|no, or answered| ANS[answers.json: answered or ignored]
  ANS --> CLS[classify each file, first match decides AE-6]
  CLS -->|full suite or unknown| FULL[every spec on disk]
  CLS -->|module file| MOD[module flows]
  CLS -->|other source| WALK[importer walk AE-5]
  WALK --> MOD
  MOD --> CLO[modules that import them, transitively]
  CLO --> SPECS[changed specs + spec-flows AE-21]
  SPECS --> OUT[summary + selected.txt AE-8, AE-2]
  OUT -->|--run| RUN[scripts/e2e-spec.sh: one worker, file order AE-22]
```

## Map check and coverage run

At each phase checkpoint, by qc (AE-26). The full coverage run of every spec is not part of it: only the user starts that, by hand.

1. qc runs `node scripts/e2e-coverage/spec-source.mjs --check --specs <focus specs of the gate row>`.
2. The check sorts each file that differs from the map: `logic-only`, `fewer-imports` and `removed` need nothing (AE-25 point 3); `new`, `imports` and `spec` are map factors with their related specs (AE-25 points 2 and 4).
3. `no coverage run needed`: done; the map stays as it is until the next build.
4. An `unjudged` file: the row fails back to the builder of the change, who names its specs in `spec-declared-files.json` or `answers.json` (`AGENTS-SETUP.md` "Test map procedure"); then step 1 again.
5. `coverage run: <run set>`: the related specs plus the feature's specs (AE-26 point 2). Over the limit of AE-26 point 3, the manager asks the user first.
   5a. `planner judgement needed`: the run set holds 35 specs or more (AE-27). The manager sends the factor files to the planner, who answers the four questions of AE-27 point 2 and returns the kept specs and `<kept> of <printed>`; the judgement is recorded (AE-27 point 3) and step 1 runs again.
6. qc runs `node scripts/e2e-coverage/run-coverage.mjs <run set>` on the dev stack with `E2E_COVERAGE=1`, then `node scripts/e2e-coverage/spec-source.mjs`; the check then prints `no coverage run needed`, and the rebuilt map is committed with the phase.

```mermaid
flowchart TD
  CHK[spec-source --check --specs focus] --> KIND{map factor?}
  KIND -->|logic-only, fewer-imports, removed| NONE[no coverage run needed]
  KIND -->|new file with no entry| JUDGE[builder names its specs: declared or answers]
  JUDGE --> CHK
  KIND -->|new, imports, spec| SET[run set: related specs + feature specs]
  SET -->|35 or more specs| PLAN[planner judges: flow, import, logic only, map AE-27]
  PLAN --> CHK
  SET -->|over the limit| ASK[manager asks the user]
  SET --> RUN[run-coverage.mjs run set, dev stack E2E_COVERAGE=1]
  ASK --> RUN
  RUN --> BUILD[spec-source.mjs build: map, hashes, imports]
```

## Full-suite run

Started only by the user, by hand, on the developer machine's local full stack (AE-11, AE-18). No agent, feature close, release or periodic run starts it.

1. The user takes the commit under test with a clean tree, stops any kept stack of another commit and starts a fresh full stack (`SMOKE_KEEP=1 pnpm smoke`) (AE-18 points 3 and 4).
2. The user runs `pnpm e2e:spec` with no argument: one run, one worker, file order (AE-22). The baseline snapshot is taken once after the stack is seeded and the runner only takes it when missing (AE-23).
3. A failure is fixed and re-tested with `pnpm e2e:spec <specs>` until every spec has passed in some round (AE-18 point 5).
4. An infrastructure failure (stack dies, Docker stops) is not a spec failure: start a fresh stack of the same commit and run only the specs not yet reached (AE-18 point 6).
5. The user may record `Last full e2e run: <date> <hash> <passed>/<total>` in `project.md`; the record triggers nothing (AE-18 point 2).

## Modules in this flow

<!-- flow-modules:start (generated by .claude/bin/module-index from `modules:`; edit only the Role column) -->
<!-- prettier-ignore-start -->

| Module | Role in this flow | Doc |
|---|---|---|
| `apps/e2e/src` | Holds the e2e helpers; the affected-spec data is in `apps/e2e/affected/` (answers, spec-flow map, selection, AE-20, AE-21) and the selector and list scripts in `scripts/e2e-affected/` (AE-19) | [src.md](../../modules/e2e/src.md) |

<!-- prettier-ignore-end -->
<!-- flow-modules:end -->

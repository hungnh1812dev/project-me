# Affected e2e runs: rules

Part of the [project spec](../../../SPEC.md). Flow `affected-e2e`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

Rules of this flow only. Rules it shares with other flows are in the files under "Also follows"; read them too. A decision id (`D..`) is indexed in [DECISIONS.md](../../global/DECISIONS.md).

## Must

1. Widen when unsure, never narrow: an unknown file selects the full suite (AE-6 point 11), and a module no flow names selects its own spec, or none when answered `noE2e`; any other such module selects the full suite (AE-6 point 6, Q-AE17).
2. Stop the importer walk at the first module file, and keep it within the 2000-file cap (AE-5 point 1).
3. Select every changed spec and every spec whose `spec-flows.json` entry names a selected flow or shell (AE-6, AE-21); with `--base` or `--files` a source file selects by the coverage map instead (AE-25).
4. Read module and flow membership from the owning files (`MODULES.md`, `FLOW.md` `modules:`) through `build-lists.mjs` (AE-19); keep spec-to-flow in `spec-flows.json` (AE-21), checked against the spec files on disk.
5. Put a file the selector cannot place to the user and store the answer in `answers.json` (AE-20); never guess an answer.
6. Run selected specs only through `scripts/e2e-spec.sh` (AE-2, AE-22), so the stack choice, the health check, the one worker and the baseline check stay in one place.
7. Start a coverage run only when the map check names a map factor, and only on the run set it prints (AE-25, AE-26); a change inside a file that keeps its import targets needs no coverage run and no map edit.
8. Hand a run set of 35 specs or more (or every spec) to the planner, who sets the exact set by the four questions of AE-27 (flow, import, logic only, map) before anything runs.

## Must never

1. Change what `pnpm e2e`, `pnpm e2e:spec` with no spec, or `SMOKE_E2E=1 pnpm smoke` run, or call them from the selector or from any agent run; the full suite is the user's to start (AE-1, AE-11).
2. Walk past a module file, or let an agent change the selector's spec list by hand (AE-5, AE-9).
3. Write anything but the lists, `selected.txt` and the summary from the selector and list scripts; never edit specs or docs from a script.
4. Retry a test to make a run green, or mark a test flaky: there is no flaky list (AE-13 to AE-17 retired).
5. Start a coverage run of every spec from an agent, or rebuild the map from a `by-spec.json` that lacks a spec on disk (AE-26 points 3 and 4).
6. Run a coverage run set of 35 specs or more as printed, or keep a spec in it only because it runs a file whose imports changed (AE-27).

## Also follows

- [global/RULES.md](../../global/RULES.md): naming (ADR 0008), constants and literals.

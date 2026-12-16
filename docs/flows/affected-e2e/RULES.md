# Affected e2e runs: rules

Part of the [project spec](../../../SPEC.md). Flow `affected-e2e`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

Rules of this flow only. Rules it shares with other flows are in the files under "Also follows"; read them too. A decision id (`D..`) is indexed in [DECISIONS.md](../../global/DECISIONS.md).

## Must

1. Widen when unsure, never to the full suite: an unknown path runs the smoke set, a module no flow names or a file no walk can place runs its app, untagged specs always run (D26, AE-4, AE-6, AE-7, AE-12).
2. Keep one seen set for the walk and stop it at the first file of another module (one hop, AE-5).
3. Select every changed spec and every spec that imports a changed `apps/e2e/src` file (AE-6).
4. Read modules, flows and spec tags from their owning files (`module-roots.txt`, `FLOW.md` `modules:`, the spec `tag` options); keep path rules and shared surfaces only in the one rule table (D26, AE-7).
5. Keep a cms-api module's flow specs for every app; keep a cms-admin or web module's flow specs only for that app (AE-10); never narrow a cms-api flow's specs to the `@cms-api` ones.
6. Run selected specs only through `pnpm e2e:spec`, so stack choice, health check, the passes and the Chromium project stay in one place (AE-2).
7. List a test as `flaky-warning` only after it failed in a parallel or group pass and passed alone in two unchanged reruns; give every entry a finding or follow-up; keep the list at 10 tests or fewer (AE-13 to AE-15).

## Must never

1. Change what `pnpm e2e`, `pnpm e2e:spec` with no spec, or `SMOKE_E2E=1 pnpm smoke` run, or call them from the selector or any run but the release run (AE-1, AE-11).
2. Walk past the first module boundary, or let an agent redo or prune the script's spec list (AE-5, D26).
3. Write anything but the graphify update and its own output from the selector or the runner; never edit specs, tags, the flaky-warning list or docs from a script (AE-13).
4. Retry a test in the parallel pass to make a run green, or list a test that fails alone (AE-14).

## Also follows

- [global/RULES.md](../../global/RULES.md): naming (ADR 0008), constants and literals.

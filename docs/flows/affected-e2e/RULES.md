# Affected e2e runs: rules

Part of the [project spec](../../../SPEC.md). Flow `affected-e2e`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

Rules of this flow only. Rules it shares with other flows are in the files under "Also follows"; read them too. A decision id (`D..`) is indexed in [DECISIONS.md](../../global/DECISIONS.md).

## Must

1. Widen when unsure: an unknown path runs the full suite, a missing graph runs whole apps, a changed file the walk cannot place runs its app (D26, AE-4, AE-6, AE-7).
2. Keep one seen set for the whole walk and stop only on a round with no new file or when every spec is selected (AE-5).
3. Select every changed spec and every spec that imports a changed `apps/e2e/src` file (AE-6).
4. Read modules, flows and spec tags from their owning files (`module-roots.txt`, `FLOW.md` `modules:`, the spec `tag` options); keep path rules only in the one rule table (D26, AE-7).
5. Add the cms-admin and web specs a cms-api file reaches (AE-10); never narrow a flow's specs to the `@cms-api` ones.
6. Run selected specs only through `pnpm e2e:spec`, so stack choice, health check and the Chromium project stay in one place (AE-2).

## Must never

1. Change what `pnpm e2e`, `pnpm e2e:spec` with no spec, or `SMOKE_E2E=1 pnpm smoke` run (AE-1).
2. Cap the walk at a depth, or let an agent redo or prune the script's spec list (AE-5, D26).
3. Write anything but the graphify update and its own output; never edit specs, tags or docs.

## Also follows

- [global/RULES.md](../../global/RULES.md): naming (ADR 0008), constants and literals.

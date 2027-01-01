# Handoff - input-hardening
Updated: 2027-01-01 after IH-2

## In progress / next
Next: IH-3 (security-qc pass) and IH-4 are committed. Checkpoint CIH-B on the dev stack (tier 2), then IH-5.
- User (2027-01-01, away for 8 hours): decide without asking; finish IH-3..IH-6 with their checks and checkpoints, then run the full coverage and the full e2e suite (this lifts "the user runs the full suite by hand" for this run) and fix the defects found. If tokens run out, wait for the reset and go on.
- Limits kept: commit on `fixed/input-hardening` only; no push, no merge, no deletion of the user's files, no production access, no change to the `abyss-dev` containers the user runs.
- Order after IH-6: CIH-C, then the final run (user 2027-01-01): every unit and integration test of every app and package, typecheck, lint, structure and doc checks, `pnpm audit --prod --audit-level high`, the coverage run of every e2e spec (`run-coverage.mjs`, stack started with E2E_COVERAGE=1) with `spec-source.mjs` to refresh the map, and the full e2e suite; fix what fails, feature close, report.

## Follow-ups
- A 413 from the body parsers has no CORS headers -> judged at CIH-A (CIHA-13): cms-admin is same-origin, nothing to do

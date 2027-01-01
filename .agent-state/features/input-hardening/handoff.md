# Handoff - input-hardening
Updated: 2027-01-01 while IH-5 is in review

## In progress / next
Next: CIH-B, CIH-C and the full e2e run passed. Running: the coverage run on a dev stack started with E2E_COVERAGE=1 (output `.e2e-coverage/by-spec.json`); it replaced the user's dev stack, whose backup is `.dev-stack/backup-2027-01-02` (abyss.dump, media, row-counts.txt): restore it after the run. Then refresh the map, run every integration test once more, feature close, report. The Mac sleeps on AC power: run `caffeinate -ims -t <seconds>` beside a long run.
- User (2027-01-01, away for 8 hours): decide without asking; finish IH-3..IH-6 with their checks and checkpoints, then run the full coverage and the full e2e suite (this lifts "the user runs the full suite by hand" for this run) and fix the defects found. If tokens run out, wait for the reset and go on.
- Limits kept: commit on `fixed/input-hardening` only; no push, no merge, no deletion of the user's files, no production access, no change to the `abyss-dev` containers the user runs.
- Order after IH-6: CIH-C, then the final run (user 2027-01-01): every unit and integration test of every app and package, typecheck, lint, structure and doc checks, `pnpm audit --prod --audit-level high`, the coverage run of every e2e spec (`run-coverage.mjs`, stack started with E2E_COVERAGE=1) with `spec-source.mjs` to refresh the map, and the full e2e suite; fix what fails, feature close, report.

## Follow-ups
- A 413 from the body parsers has no CORS headers -> judged at CIH-A (CIHA-13): cms-admin is same-origin, nothing to do
- Uncapped inputs found by IH-6 (acceptance 2: new tasks, not fixed silently), each bounded only by the request body limit:
  1. component items in one single document write (the bulk routes cap them with `BULK_LIMITS.MAX_COMPONENT_ROWS_PER_ITEM`)
  2. number of `fields` in a content type definition (owner only)
  3. length of subject, action and field names in role permissions and API token scopes (compared with known names; an unknown one is refused)
- Questions for the user: (1) the 100 KB body limit answers 413 before a single write reaches the 200 000 character richtext cap: raise the limit of the document write routes or lower the cap? Both approved numbers are unchanged; the form now names the size. (2) A 404 repeats the request path and the query string (Nest default, `Cannot POST <path>`): accept, or answer a fixed message?
- Security-qc note, low: a request that declares a large body and sends nothing is held by Traefik until its own timeout; cms-api itself answers 413 at once.
- Not probed, low: routes declared with `@All`, hostile headers on write routes, invalid UTF-8 in a multipart part.

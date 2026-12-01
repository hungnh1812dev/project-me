# schema-save-followups
Done: 2026-12-01 · Commits: 2ff742186be84125cc3d1550e57d772496e511c2..2ff742186be84125cc3d1550e57d772496e511c2 (no product commit) · Apps / packages: none (checks only)

## Overview
Checked two notes from the schema-save qc run on the dev stack: the first-load 502s on the refresh and setup-status routes, and whether a pasted Import JSON value reaches "Load schema". Both verdicts are `not a bug`. No product code changed.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| First-load 502 check | Confirmed the 502s come from the dev proxy while the API is not yet listening; the session survives a reload | SSF-1 |
| Import JSON paste check | Confirmed a pasted Import JSON value loads the schema tree through typing, paste, drop and fill | SSF-2 |

## Structure
None (no product, test or config file changed).

## Major issues
None

## Follow-up
- A reload of a second tab sends two `POST /auth/refresh` calls (both 200). Not investigated; see `features.md` Follow-ups.

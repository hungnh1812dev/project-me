# Summary - ci-graph-layout

Type: Chore · Size: medium · Base: b54ee87c · Commits: 4afaa1e3 (head)

## Overview
The GitHub Actions CI graph had 12 crossing lines, because each publish job waited on `changes`, its app job and `repo`. The publish rule is now one `publish-gate` job, and each publish job needs only that gate. The graph reads in four stages: changes and repo, app flows, publish gate, publish jobs. The publish result is the same for every ref type (ADR 0039 table). Publish jobs now start after every affected app flow finishes, not only their own.

## Structure
- `.github/workflows/ci.yml`: new `publish-gate` job; publish jobs read only its outputs.
- `.github/scripts/publish-gate.sh` (new): the publish rule, with the app list in one place.
- `.github/scripts/publish-gate.test.sh` (new): 13-case truth table.
- `docs/deployments/ci-cd.md`, `docs/guidelines/run-checks-locally.md`: flow, job table, timing note, test command.
- `docs/adr/0039-ci-publish-gate.md`: design record (implemented).

## Commits
- 4afaa1e3 ci(root): add a publish gate job so the CI graph reads in stages

## Resolved issues
None (major issues).

## Open limits
- The graph shown on GitHub is only checked on the next push (no local actionlint; ci-cd.md blocker B4).

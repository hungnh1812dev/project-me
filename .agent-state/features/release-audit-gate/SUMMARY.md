# release-audit-gate

## Overview
- Dependency audit runs only on tag (release) runs; each publish job waits for the `repo` job and, on a tag, needs it green.
- The release-tag skill runs the high-level prod audit first and stops before any version bump on a finding.

## Structure
- `.github/workflows/ci.yml`: audit step tag-only; publish jobs gated on `repo`.
- `.claude` (submodule): `skills/release-tag/SKILL.md` (commit e5a6bc0, not pushed).
- `docs/deployments/ci-cd.md`, `docs/deployments/release.md`, `docs/guidelines/run-checks-locally.md`: audit timing.
- `CHANGELOG.md`: `## Unreleased` entry.

## Commits
- 1284f81d (RAG-1)
- 8ad6804e (RAG-2; submodule e5a6bc0)

## Resolved issues
None (major issues).

# app-tag-release - summary

## Overview

The release CI now runs only on app tags (`<app>@<x.y.z>`), with no repo tag and no code-change check. A new app tag builds, publishes and deploys its own app; the `release-tag` skill makes and pushes app tags only, each app from its previous app tag. Type: Chore (CI and release tooling only). Decision: SPEC D29, ADR 0031.

## Sub-features

- ATR-1: an app tag starts the release run of its own app (security gate: ci.yml triggers on the three app tag patterns only; release-apps.sh releases only the tag's app after the version and main-ancestor guards, fail closed; per-app deploy concurrency).
- ATR-2: `release-tag` makes and pushes app tags only (release.sh bump and tag per app, no repo tag, push groups of at most three; skill updated).
- ATR-3: deployment docs (ci-cd, release, devops-runbook) describe one app tag per run, no repo tag, per-app deploy group.

## Structure

- `.claude` (submodule): `release-tag` skill.
- `.github/workflows`: ci.yml, cms-api.yml, _publish.yml.
- `.github/scripts`: release-apps.sh and its test, pipeline-target.sh (comment).
- `scripts`: release.sh and release.test.sh.
- `docs/deployments`: ci-cd.md, release.md, devops-runbook.md.

## Commits

- d00c3dcd (ATR-1)
- e4ebecd5 (ATR-2)
- beba7c71 (ATR-3), head

## Resolved issues

None (no findings were raised for this feature).

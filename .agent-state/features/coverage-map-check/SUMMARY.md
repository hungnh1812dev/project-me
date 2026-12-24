# coverage-map-check
Done: 2026-12-24 · Commits: b171b47a..66954277 · Apps / packages: scripts (e2e tooling), apps/e2e (map file only)

## Overview
The e2e coverage check no longer asks for a coverage run of every spec after a logic-only change. It sorts each changed file by its runtime imports and asks for a run only for changes that can alter the map, on the related specs and the feature's specs.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Map check by import change | Sorts changes (logic-only, imports, new, spec, removed, fewer-imports, unjudged) and prints the run set or "no coverage run needed" | CMC-1 (35f426c4, built as DR1 in conflict-word-highlight; map refresh 66954277) |

## Structure
- scripts/e2e-affected/ — source-imports.mjs (new, the one reader of runtime imports); build-lists.mjs (uses it)
- scripts/e2e-coverage/ — spec-source.mjs (build guard, `_fileHashes`, `_fileImports`, `--check`); map-check.mjs (new, the kind sorting)
- .husky/pre-commit — warning names the run set
- apps/e2e/affected/ — spec-source-files.json (refreshed, carries `_fileImports`)

## Major issues
| Issue | Problem | Impact | Root cause | Fix |
|---|---|---|---|---|
| None | | | | |

# Affected e2e

Done: 2026-11-29 · Commits: 5806fad2..cf3c0442 · Apps / packages: apps/e2e (root package.json script)

## Overview
Picks the e2e specs a change can affect, from the changed files, so a run can target them instead of the full suite. The full suite still runs once at the feature end (AE-11).

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Affected-spec rules | Rule table, tag and module parsers, file-level import edges | AFF-1 |
| Affected-spec walk | Importer walk, changed file to spec mapping, summary | AFF-2 |
| `pnpm e2e:affected` | Command that runs the selected specs | AFF-3 |

## Structure
```
apps/e2e/
  README.md
  tsconfig.json
  src/
    AffectedSpecs.command.ts, AffectedSpecs.command.test.ts
    AffectedSpecs.constants.ts
    AffectedSpecs.rules.ts, AffectedSpecs.rules.test.ts
    AffectedSpecs.selection.ts, AffectedSpecs.selection.test.ts
    SpecTags.contract.test.ts
docs/modules/e2e/src.md
package.json
```

## Major issues
None

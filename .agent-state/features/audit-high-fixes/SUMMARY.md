# audit-high-fixes
Done: 2026-12-22 · Commits: 75a92aac..33dcbaee · Apps / packages: cms-admin, form-commons, ab-slider, root, e2e

## Overview
Clears the high and critical findings of the dependency audit: the production audit's high findings (mysql2 under Prisma, systeminformation) and the critical dev-server finding in vite. No major-version upgrades.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Root dependency overrides | Forces mysql2 3.27.0 under Prisma and refreshes systeminformation to 5.33.37 | AHF-1 |
| Vite pin | Pins vite 8.3.8 in cms-admin, form-commons and ab-slider | AHF-2 |

## Structure
- apps/cms-admin/ — package.json (changed)
- apps/e2e/affected/ — answers.json (changed)
- packages/ab-slider/ — package.json (changed)
- packages/form-commons/ — package.json (changed)
- root — pnpm-lock.yaml, pnpm-workspace.yaml (changed)

## Major issues
None

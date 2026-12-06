# prod-audit-fixes
Done: 2026-12-06 · Commits: 8ad6804e..0f450741 · Apps / packages: root (lockfile), apps/cms-admin, apps/web

## Overview
Clears the open production dependency-audit advisories by refreshing or pinning three vulnerable packages: cross-spawn, react-router and dompurify. No source code changed.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Transitive cross-spawn fix | Lockfile-only refresh to cross-spawn 7.1.2 (three advisories) | PAF-1 |
| cms-admin react-router pin | Pins react-router 8.5.3 (two advisories) | PAF-2 |
| web dompurify pin | Pins dompurify 3.5.1 (one advisory); audit gate passes | PAF-3 |

## Structure
- `pnpm-lock.yaml` (changed, root)
- `apps/cms-admin/package.json` (changed)
- `apps/web/package.json` (changed)
- `CHANGELOG.md` (changed)

## Major issues
None

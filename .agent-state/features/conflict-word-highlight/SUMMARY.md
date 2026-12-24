# conflict-word-highlight
Done: 2026-12-24 · Commits: 2a7ccc5d..66954277 · Apps / packages: apps/cms-admin, apps/cms-api, apps/e2e, scripts

## Overview
In the conflict merge dialog, the words that differ are marked on each side (saved in one style, mine in another), so editors see what changed. Presence heartbeat is now 60 s and presence entries live 150 s.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Changed-word rule | Compares words of the two texts, limit 2 000 per side | CWH-1 (21861142) |
| Marks in the merge dialog | Marks both sides, hidden prefix and count for screen readers | CWH-2 (b8bca867, fix 83236b0b) |
| Presence timing | Heartbeat 60 s, expiry 150 s | CWH-4 (ed0ab888), CWH-5 (6af31083) |
| e2e | Changed words and presence timing specs | CWH-3, CWH-6 (b171b47a) |
| Coverage map check (direct request) | Coverage runs only for changes that can alter the map | DR1 (35f426c4, map refresh 66954277) |

## Structure
- apps/cms-admin/src/views/document-edit/merge/ — ChangedWords.rules.ts (new, with tests), ConflictMergeModal.tsx and DiffViewerBlock.tsx (changed, marks on both sides)
- apps/cms-admin/src/views/document-edit/ — PresenceBanner.tsx (changed)
- apps/cms-admin/src/features/content/ and src/config/locales/en/ — presence heartbeat constant and copy keys (changed)
- apps/cms-api/src/modules/documents/domain/ — presence TTL constant (changed)
- apps/e2e/tests/ — ContentConflict.e2e.spec.ts, ContentPresence.e2e.spec.ts (changed); apps/e2e/src/Apps.contract.ts (changed); apps/e2e/affected/ — spec-source-files.json (refreshed)
- scripts/e2e-affected/ — source-imports.mjs (new), build-lists.mjs (changed)
- scripts/e2e-coverage/ — spec-source.mjs, map-check.mjs (new)
- .husky/pre-commit (changed); docs/modules/cms-admin/document-edit.md (changed); apps/cms-admin/README.md and apps/cms-api/README.md (changed)

## Major issues
| Issue | Problem | Impact | Root cause | Fix |
|---|---|---|---|---|
| None | | | | |

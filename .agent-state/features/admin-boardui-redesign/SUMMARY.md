# admin-boardui-redesign
Done: 2026-12-27 · Commits: fab2c6b0..2947c6bf · Apps / packages: apps/cms-admin, packages/form-commons, apps/e2e, scripts

## Overview
Every cms-admin screen has the look of BoardUI (free, MIT) with the motion of beUI (free, MIT), light only, rebuilt on our own primitives and tokens with Inter as the font. Routes, texts, roles and API calls did not change; apps/web looks the same.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Theme, controls, shell | BoardUI tokens, Inter, buttons with five states and a circle spinner, cards, overlays, inset sidebar | ABR-1 (f8f027f5), ABR-2, ABR-3 (a09058a5), ABR-4 (056ca029), ABR-5 (137d89f2), button states (6c093f65, de4869da) |
| Lists | One table card, sticky header, bulk bar in place of the filter buttons, rows kept while loading | ABR-6 (1733ef81), ABR-7 (c882d5dd), ABR-8 (f8104fb2), ABR-9 (e02b447c) |
| Other screens | Status home, signed-out pages, document edit, file library and picker, schema builder, account pages | ABR-10 (9c6e8e6e), ABR-11 (a8ca82ae), ABR-12 (2d568aba, d9e5ffc8), ABR-13 (4c96547d), ABR-14 (e59b294b), ABR-15 (9333f7fd) |
| README | Nine screenshots in the new look, sample data | 2947c6bf |

## Structure
- packages/form-commons/src/styles/ (theme and tokens), src/components/ (controls, cards, overlays, table; new forms/sortable-sheet/SheetFrame.tsx, SheetSkeleton.tsx)
- apps/cms-admin/src/styles/ (new fonts.css), src/components/ (new Chip.tsx), src/features/, src/views/, src/config/locales/index.ts
- apps/e2e/tests/, scripts/e2e-snapshot.sh; THIRD-PARTY-NOTICES.md (new)
- docs/apps/cms-admin/, docs/modules/, docs/screenshots/, CHANGELOG.md

## Major issues
| Issue | Problem | Impact | Root cause | Fix |
|---|---|---|---|---|
| Lost edits | Text typed between a document write and the reload of its draft disappeared | Silent data loss; existed before | The form was rebuilt from the server's data | Fields are locked for that time (7814bcf3) |
| React `use()` error | Console error on a hard load of the schema builder (dev) | Noise; existed before | Conditional `use()` in `useScreenText` | The hook throws the pending load (9d16f60a) |
| e2e restore race | Restoring the database sometimes failed | Flaky e2e runs | cms-api reconnected between the disconnect and the drop | `DROP DATABASE ... WITH (FORCE)` (aa41264f); proved on a throwaway Postgres, not yet rerun on the production stack |

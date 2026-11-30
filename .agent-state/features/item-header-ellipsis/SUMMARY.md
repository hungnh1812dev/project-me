# item-header-ellipsis
Done: 2026-11-30 · Commits: 779805e2..27091c6e · Apps / packages: cms-admin, e2e

## Overview
A long repeatable item title in the content editor no longer overlaps its buttons. The header stays on one line and ends with an ellipsis; the remove and move controls keep their size. The full title stays as the accessible name of the toggle, with no hover tooltip.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| One-line item header | Long item header stays on one line with an ellipsis; controls keep size | IHE-1 (63f6d9cc) |

## Structure
- apps/cms-admin/src/features/content/: ComponentList.tsx (changed), ComponentList.test.tsx (changed)
- apps/e2e/tests/: ComponentItemCollapse.e2e.spec.ts (changed, +58 lines)
- docs/modules/cms-admin/content.md (changed)

## Major issues
None

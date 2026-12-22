# collection-list-table (feature 85) · summary

## Overview
Shared table pagination (rows per page, page select, Previous/Next) on every paged table; collection list gets an ID column, a sortable Status column, a filter bar (AND/OR groups, debounced) and a row actions menu (Edit, Publish, Unpublish, Delete). The REST list and read answer `id` and `publishState` as sort and filter keys; GraphQL is unchanged.

## Built
- Shared pagination (form-commons `TablePagination`) and cms-admin pagination wrapper, `TABLE_PAGE_SIZES`, `useTablePaging`.
- Accounts, API tokens, audit logs, reviewer sessions, backups, media library and picker take rows per page.
- Collection list: shared pagination, reviewers capped at 50 rows, ID and Status columns, filter rules and filter bar, row actions menu.
- `lifecycleActionsOf` (features/content) decides edit, publish, unpublish, discard and delete.
- REST-only filter methods `ncontains`, `between`, `nbetween`; `where[i]` / `join[i]` grammar beside `filter[...]`; OR groups ANDed with status and row conditions.
- Client `deleteDocument` call (outside the task list; see follow-ups).
- E2e: TablePagination, DocumentListQuery (17 tests), CollectionListTable, and the coverage map for the new specs.

## Structure (changed paths, base d90b1e66..head 7411c771, 24 commits)
- apps/cms-admin: 53 files (collection list, pagination, filters, row actions, pages with rows per page)
- apps/e2e: 23 files (new and moved specs, coverage map)
- apps/cms-api: 19 files (REST list and read, filter grammar, limits)
- docs/modules: 15 files (module docs for the changed modules)
- packages/form-commons: 4 files (TablePagination)
- scripts/e2e-coverage: 1 file

## Commits
d90b1e66 is the base; the feature's commits (short hashes, oldest first, through 7411c771): 3c05a4d0 and the rest of the 24 in `git log d90b1e66..7411c771`.

## Issues found and fixed
- CCLA-qc-1 · Problem: pressing Enter on "Next page" that reached the last page left keyboard focus on BODY, outside the pagination row. Impact: keyboard and screen-reader users lost their place in every table using the shared pagination. Root cause: the pressed button became disabled and was swapped for a focusable wrapper, so the focused element was unmounted. Fix applied: TablePagination moves focus to the other step button when the pressed one becomes disabled; unit test added.
- CCLA-qc-2 · Problem: AuditLogsPage:351, SchemaBuilder:776 and WebSession:247 failed in the CCLA-12 gate set. Once :351 passed, AuditLogsPage:400 (admin has no menu item) failed too. Impact: the CCLA tier 2 checkpoint could not pass. Pagination was not affected. Root cause: a separate 63-spec e2e run (20:43-21:34) used the same dev stack while qc runs 2-4 were going. It turned the owner's TOTP on and off and restored snapshots, so the owner session dropped and two-factor was already off at cleanup (the 409 was TWO_FACTOR_NOT_ENABLED). AuditLogsPage:400 was a stale test: it stubbed only `role` on /auth/me, but since develop 1e35d0aa the menu reads `rolePermissions` from the session. Fix applied: the three specs pass on an idle dev stack with no code change. A new `showOwnerAsRole` in Session.fixture stubs both the role and that role's rows, and AuditLogsPage:400 uses it.
- CCLB-11 (security, not a task): the id / publishState counterpart lookup uses constant predicates per branch (commit 87572f57).
- CCLC fix: SortableSheet wrapper `relative` keeps the hidden header text in its scroll wrapper (f469ec61).

## Open items
Listed in `features.md` `## Follow-ups` under collection-list-table (the delete route note, the reserved `publishState` field name, a flaky unit test, Prettier warnings on new specs, a stray test-server pid).

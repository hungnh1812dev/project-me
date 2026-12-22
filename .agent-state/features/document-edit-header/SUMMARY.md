# Summary - document-edit-header

## Overview
- The document edit page gets a sticky panel header with the type name as the only title, Save, Publish and a More actions menu (Unpublish, Discard). The header stays under the top bar and the toast sits below it at 375 px.
- Built: DEH-1 destructive tone for dropdown menu items; DEH-2 sticky header with the type name; DEH-3 Save, Publish and the More actions menu; DEH-4 e2e specs follow the header; DEH-5 e2e spec for the header. Direct requests: DR1 toast below the sticky header at 375 px; DR2 long type name cut on one line in the header.
- Phase 1 checkpoint CDEH passed (qc pass, security pass; user yes 2026-12-21).

## Structure (changed files, by app/package)
- packages/form-commons: `ui` DropdownMenu (destructive variant), Toast; index, public API snapshot, README.
- apps/cms-admin: `views/document-edit` (DocumentPanelHeader new; DocumentActions, DocumentEditPage and its tests); components PageStates, layouts AppShell and TopBar; styles app.css; config/locales/en (Content, copy snapshot); two collection-list tests.
- apps/e2e: new DocumentEditHeader spec; six existing specs updated; affected/ maps.
- docs: global reference api-contract and canonical-values; modules cms-admin components and document-edit; form-commons ui and README.

## Commits
Range 7fddb56c..56d25fbd (head 56d25fbd):
- 19c0ab8e feat(form-commons): add a destructive variant to dropdown menu items
- aa9c160a feat(cms-admin): add a sticky panel header to the document edit page
- af364e8f feat(cms-admin): move Unpublish and Discard into a More actions menu in the header
- baee6333 fix(cms-admin,form-commons): show toasts below the sticky document header
- f0080c41 fix(cms-admin): place the toast from the sticky header's bottom edge
- 56a4e32f test(e2e): follow the sticky header, the plain heading and the More actions menu
- bfeb7343 fix(cms-admin): cut a long document type name on one line in the sticky header
- 29333734 test(e2e): cover the sticky document edit header
- e2418856 test(e2e): use the endpoint map for document paths in the admin read-requests spec
- 56d25fbd style(docs): format the api-contract and canonical-values references

## Major issues (resolved)
- DR1-qc-1: 375 px toast still overlaps the header controls (high, qc)
  - Problem: at 375 px the success toast covered the Publish button by about 10 px.
  - Impact: the user could not reach Publish for the toast's lifetime.
  - Root cause: the toast offset was top-bar height plus header height, which assumes the header is stuck under the top bar; unscrolled it sits lower in the page flow.
  - Fix applied: offset taken from the header's own bottom edge, re-read on scroll and resize (commit f0080c41).

## Open risks
- None recorded. Hook note: spec-source-files.json was stale for the cms-admin specs; no coverage run was done for this feature.

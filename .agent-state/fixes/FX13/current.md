# Current Unit: FX13
## FX13 Single-type page: console error and unreachable forbidden notice
Status: ready-for-checks
What was built: CONTENT_LIST view entry now preloads the same screen text as CONTENT_EDIT (content, media, access), so the single-type page's MediaField no longer errors. On the single-type page a 403 on the document read now shows copy.collection.forbidden (the check runs before isMissing, which also matched 403); 404 still shows not-found.
Changed files (worktree /Users/hungnguyenhuy/workspace/projects/project-me/code-fix-single-type-page, branch fixed/single-type-page-console, from 045e7941):
- apps/cms-admin/src/views/Views.registry.ts - CONTENT_LIST textScreens = content, media, access
- apps/cms-admin/src/views/document-edit/DocumentEditPage.tsx - forbidden check before isMissing, for the single draft read only
- apps/cms-admin/src/views/Views.registry.test.ts - list and edit text screens equal (fails before fix)
- apps/cms-admin/src/views/document-edit/DocumentEditPage.single.test.tsx - 403 shows forbidden, 404 shows not-found (403 test fails before fix)
Behaviour to verify:
- /content/<single slug> with a media field, as admin - renders, no console error (AdminContentCards, MediaAttach e2e)
- single type whose document read returns 403 - forbidden notice, not not-found
- collection list and edit pages - unchanged
Security-relevant: none
Checks needed: qc-browser tier 2 (pnpm e2e:spec AdminContentCards MediaAttach on the dev stack, not run by builder)
Risk: normal
Verification: format pass · build/type-check pass (tsc --noEmit) · unit tests pass (cms-admin 1264, 130 files) · docs n/a (content.md lists no screens) · module docs n/a (module-index not available in the worktree; no file added or removed)
Proposed commit: |
  fix(cms-admin): load media text on the single-type page and show its forbidden notice
Deletions needing approval: none
Fix log:
- n/a

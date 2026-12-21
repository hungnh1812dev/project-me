### FX13 Single-type page: fix the console error and the unreachable forbidden notice

Urgency: hotfix (redone 2026-12-21 from break/content-read-api after the develop-based attempt was discarded: CR-9 code is not on develop)
Branch: fixed/single-type-page-console
Worktree: /Users/hungnguyenhuy/workspace/projects/project-me/code-fix-single-type-page

Goal: the single-type page at /content/:slug loads the screen text its fields need (media, access) without a console error. A 403 on a single type shows the forbidden notice, not the not-found text.

Repro: open a single type with a media field at /content/<single-slug> as admin. The console shows a React error from MediaField.tsx:22/28 (useScreenText). The e2e tests AdminContentCards "no console error in the walk" and MediaAttach "the console stayed clean" fail. For the second point, make the draft request of a single type return 403; the page shows the not-found text.

Acceptance:
1. The CONTENT_LIST view entry loads the same screen text as CONTENT_EDIT (content, media, access). A test on the registry or the route fails before the fix.
2. The single-type page with a media field renders with no console error. The 2 e2e tests pass.
3. A 403 on a single type shows copy.collection.forbidden. A 404 still shows the not-found text. A test for each.
4. Collection pages behave as before.

Verify: tier 1 - `pnpm test` for apps/cms-admin (the views and document-edit tests); tier 2 (qc re-runs): `pnpm exec playwright test AdminContentCards MediaAttach` on the dev stack (apps/e2e).

Files: apps/cms-admin/src/views/Views.registry.ts, apps/cms-admin/src/views/document-edit/DocumentEditPage.tsx, their tests in apps/cms-admin/src/views/, docs/modules/cms-admin/content.md if it lists the screens.

Found by: CR-10 e2e run (features content-read-api, CR-9 code). Existing: CR-9 (045e7941), CR-10 (uncommitted, waits for this fix).

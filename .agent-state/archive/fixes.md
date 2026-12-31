FX1 Add page-cv-b.json to the expected schema list in SchemaJson.rules.test.ts · 6b5cea4f
FX2 Fix no-underscore-dangle lint failure in the e2e CSP watch fixture · e015644b
FX3 e2e lint: child_process import and __xss underscore · e01d06db
FX4 Schema builder page: no owner intro and no schema-save call for a non-owner · 2ff74218
FX5 Commit the CV-B to CV-type-b change: module docs, CHANGELOG, two commits · 89972198, 35bc2bc0
FX6 Type the untyped vi.fn() in ConsentGate test · e1428cc6
FX7 Add module-consent and module-footer to expected schemas in SchemaJson.rules.test.ts · 25a1d93e
FX8 Fix failing `pnpm typecheck` in apps/e2e · 7283b2ae
FX9 Fix cms-admin PublicConstants contract test for the new AVATAR_NOT_AN_IMAGE auth code · 6cf59ad5
FX10 Fix the failing GET /auth/me integration test (avatar field) · b5c92346
FX11 release.sh tag fails with an empty app tag list · 6eec6dc2
FX12 Reviewer single-type page loads forever when revisited (cache hit) · 624b489b · fixed/reviewer-single-type-redirect
FX13 Single-type page: load media text and show the forbidden notice · 7d60989b · fixed/single-type-page-console
FX14 Neutral heading on read-only and no-access document pages · 19570542 · fixed/single-document-headings
FX15 Collection list shows a blank filter alert on a 400 that is not a filter refusal · 21e31024 · hotfix/collection-list-refusal (test map 6b82b9e1)
FX16 Update list tests to the default page size of 10 · 61a929ad · fixed/test-page-size-10
FX17 Fix @abyss/e2e typecheck (ImportMeta.env and axios config typing) · 88d4265c
FX18 Two e2e specs fail in the full coverage run (AdminCardScreens, MobileNavDrawer) · not reproduced / flake, see FX19
FX19 Stabilise the mobile drawer outside-tap close in MobileNavDrawer spec · d462f386 · fixed/mobile-drawer-outside-tap-spec
FX20 Always send pageSize in the content list request · 9d9c3346 · fixed/content-list-page-size
FX21 Restore the cms-admin env and axios types in the e2e typecheck · 9137dbe3 · fixed/e2e-typecheck-interceptor-path
FX22 Make the e2e cms-admin type references lint-clean · c108ca33 · fixed/e2e-cms-admin-types-lint
FX24 Richtext toolbar paints over the sticky document header · 25461e87 · fixed/richtext-toolbar-header-overlap
FX25 ab-slider format check fix · 73e3882e · fixed/ci-format-build-ab-slider
FX26 cv-type-b company bar and login reviewer entry (repro, preview, measurements) · 1a46ea29, c2028973, ce7cde8b, 678bfc11 · feature/login-reviewer-entry
FX27 Fix the cms-api Jest load error for ESM-only packages · d4e7d01f · hotfix/htmlparser2-esm
FX28 Load ESM-only packages in the cms-api integration Jest project (drop the vm-modules flag) · 5599e617 · hotfix/integration-esm
FX23 Side menu of cms-admin is hard to tell apart · resolved by sidemenu-redesign (745d9881)

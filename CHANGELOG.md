# CHANGELOG

Every release of the repository, newest first. Each entry gives the repo version, the version of each app and package, the changes (new features, changes, bug fixes) and the DevOps patches the deploy repo must apply for it. How a release is versioned and recorded: [docs/global/FLOW.md](docs/global/FLOW.md) "Versions and change log".

Versions follow [Semantic Versioning](https://semver.org/). The repo version names the release; an app's version changes only in a release that changes that app.

## Unreleased

## 0.15.3 (2027-01-02)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.15.3  |
| cms-api       | 0.14.3  |
| cms-admin     | 0.14.3  |
| web           | 0.14.4  |

- Feature(cms-api): a migration that takes an option from an `enumeration` field, or turns a field into one, stops before the deploy when a stored value is outside the options, and names the documents to correct; a schema builder save gets the same check (CM-19) - branch: feature/enum-options-guard
- BugFixed(cms-api): a create or update of one document takes a body of up to 1 MB, so a `richtext` can reach its 200,000 character cap; the other signed-in routes keep 100 KB (D28) - branch: fixed/doc-review-defects
- BugFixed(cms-api): an unknown route answers 404 with the message `Not Found`, no longer with the path and query string that were sent (D28) - branch: fixed/doc-review-defects
- BugFixed(cms-admin): the list filter bar offers Status only to who sees the Status column (CE-21) - branch: fixed/doc-review-defects
- BugFixed(cms-admin): an `integer` field with `unsigned` shows an error on a negative number, and a required `enumeration` offers no empty choice once it has a value (CE-2); `GET /content-types` reports `required` and `unsigned` for this - branch: fixed/doc-review-defects
- BugFixed(cms-api): rows that tie in a sorted document list follow the default order, last updated first (CE-20) - branch: fixed/doc-review-defects
- BugFixed(cms-api,web): a published row keeps the creation time of its document, and two projects with the same `sortOrder` show the older one first (AM-4); a row published before this release takes its real creation time at the next publish - branch: fixed/doc-review-defects
- Chore(root): js-yaml 3.15.3 and 4.3.3 in the lockfile, for GHSA-2xrw-5p2q-h55j (development and test tools only) - branch: fixed/doc-review-defects
- BugFixed(cms-admin): the change password page is one centred card with the app icon and a full-width button, like the sign-in pages - branch: fixed/doc-review-defects
- Chore(cms-admin): the app shell moved to `app/shell`, and `components/` may no longer import a feature - branch: fixed/doc-review-defects
- Chore(web): the theme button moved next to the site header, and a feature may no longer import `components/` - branch: fixed/doc-review-defects
- Chore(cms-api): module facades export no adapter except the four the CLIs build by hand, checked by a new architecture test - branch: fixed/doc-review-defects
- Chore(cms-api, cms-admin): the two checks of a `metadata` value are tested with one shared set of accepted and refused values - branch: fixed/doc-review-defects
- Chore(root): the `.claude` submodule is updated, its test-tiers and change-types skills name commands that exist - branch: fixed/doc-review-defects
- Chore(root): the stale `scripts/e2e-affected/build-spec-source.mjs` is removed - branch: fixed/doc-review-defects
- BugFixed(cms-admin): the audit log page filters by actor type and by one reviewer session (SA-3) - branch: fixed/doc-review-defects
- BugFixed(cms-admin): the document header keeps the name and the actions on one row on a phone and has its blur (CE-18); a toast fades out in 200 ms (ADM-8) - branch: fixed/doc-review-defects
- BugFixed(cms-admin): the nginx health routes write no access log line - branch: fixed/doc-review-defects
- BugFixed(cms-admin): the browser's back and forward buttons ask before unsaved schema work is left (SB-13) - branch: fixed/doc-review-defects
- BugFixed(cms-admin): the API status tiles have their icon square (ADM-18) - branch: fixed/doc-review-defects
- BugFixed(web): on the About me pages the focus moves to the page when coming from another section, every link and button in the content is 44 px high, every text block rises into view, and the repository link shows its arrow instead of `&nearr;` (AM-17, AM-18) - branch: fixed/doc-review-defects
- BugFixed(ab-slider): virtual slides are named by their place in the whole list (AS-42), and the autoplay button works outside the slider's root (AS-34) - branch: fixed/doc-review-defects
- BugFixed(web): every unknown path under `/cv` carries the robots meta tag of the CV pages (PS-5) - branch: fixed/doc-review-defects
- BugFixed(web): the link to all projects on `/about-me` shows with two projects or fewer too (AM-4) - branch: fixed/doc-review-defects
- BugFixed(ab-slider): the progress rings do not advance the slider under reduced motion (AS-15), `pause()` and `toggle()` keep the remaining time (AS-33), and the counter is hidden while the slider is inactive (AS-31) - branch: fixed/doc-review-defects
- BugFixed(cms-api): a document write refuses more than 200 component items, a definition more than 200 fields in one list, and a permission or token scope a name over 300 characters (D28) - branch: fixed/doc-review-defects
- BugFixed(cms-api): a route that needs no session refuses a request body over 16 KiB with 413, form-encoded bodies included; the 100 KB limit of the other routes is set by cms-api itself (D28) - branch: fixed/input-hardening
- BugFixed(cms-api): a body over its limit is refused at once instead of after the client has sent all of it, and a form body with too many or too deeply nested fields answers 413 or 400, not 500 (D28) - branch: fixed/input-hardening
- BugFixed(cms-api): U+0000 or a lone surrogate in a path, query, body, GraphQL query or upload alt text answers 400 naming the field, before any guard or database call (D28) - branch: fixed/input-hardening
- BugFixed(cms-api): a cut off or malformed multipart upload answers 400, not 500 (D28) - branch: fixed/input-hardening
- BugFixed(cms-admin): saving a document over the body limit says that it is too large, not that something went wrong on the server - branch: fixed/input-hardening
- BugFixed(form-commons): a screen reader reads the description and the error of a richtext field - branch: fixed/input-hardening
- BugFixed(cms-api): a GraphQL variable with a wrong enum value is answered as `GRAPHQL_VALIDATION_FAILED`, not as an internal error, and its value is no longer written to the log (D28) - branch: fixed/input-hardening
- BugFixed(cms-api): a refused role permission or API token scope no longer repeats the sent subject, action, field or variable in its message (D28) - branch: fixed/input-hardening
- BugFixed(cms-api): owner setup refuses an email over 254 characters, as every other email input does (D28) - branch: fixed/input-hardening
- Chore(cms-api,web): a probe set sends hostile values to every write route of cms-api and every BFF route of web; a new route without a probe fails the test (D28, criterion 32) - branch: fixed/input-hardening
- BugFixed(cms-api): a document write refuses a `text` over 1,000, a `string` over 20,000 or a `richtext` over 200,000 characters and a `json` value over 64 KiB or nested deeper than 20 levels, naming the field and the rule; the caps are in `public-constants.json` (D28) - branch: fixed/input-hardening
- BugFixed(cms-admin): the document form shows an error on a field whose text or JSON is over its cap, on blur and on save, and does not send it (D28) - branch: fixed/input-hardening
- BugFixed(cms-api): an upload with a second file or a file in a wrong field no longer stops the API process - branch: fixed/input-hardening
- BugFixed(base-config): `pnpm lint` refuses `dangerouslySetInnerHTML` in every file, web's `src/lib/html-parser/` included (D34) - branch: fixed/security-access-gaps
- BugFixed(cms-api): a reviewer who enters again with a live pass holds one seat, not two, and the end time of an already ended session no longer changes (docs/flows/reviewer/SPEC.md RV-4, RV-5) - branch: fixed/security-access-gaps
- BugFixed(cms-api): `GET /reviewer/sessions` and `PUT /reviewer/settings` answer `404 REVIEWER_FEATURE_OFF` before authentication while the reviewer feature is off (D2a) - branch: fixed/security-access-gaps
- BugFixed(cms-api): a closed `POST /setup/owner` answers 404 without a human check token, so the route no longer shows that it exists (D1) - branch: fixed/security-access-gaps
- BugFixed(cms-api, cms-admin): an owner setup attempt with the right token but invalid values or a taken email is written to the audit log (`invalid_body`, `email_taken`; D15) - branch: fixed/security-access-gaps
- BugFixed(cms-api, web): a library image in rich text is dropped when its address is over the 2048 character cap (docs/flows/richtext/RULES.md rule 3) - branch: fixed/security-access-gaps
- Chore: rewrite the module and project docs from the current source code - no branch
- Feature(cms-api, cms-admin, e2e): the home page shows the owner successful, failed and blocked sign-ins with a warning when they look like an attack; requests stopped by the rate limit or the human check are now counted in the audit log (docs/flows/security-audit/SPEC.md SA-22 to SA-24, D42) - branch: feature/activity-stats
- Feature(cms-api, cms-admin, e2e): the home page shows the share of published, modified and draft documents, counted at most every 30 minutes (`GET /document-stats`, docs/flows/content-editing/SPEC.md CE-25) - branch: feature/activity-stats

## 0.15.2 (2027-01-01)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.15.2  |
| cms-api       | 0.14.2  |
| cms-admin     | 0.14.2  |
| web           | 0.14.3  |

- Feature(cms-api, cms-admin, e2e): the home page charts reviewer visits, documents read and activity by area from a cached statistics route (`activity_stats:read`, docs/flows/security-audit/SPEC.md SA-18 to SA-21, D41) - branch: feature/activity-stats
- BugFixed(root): the `Tag` job of `_publish.yml` retries its GHCR calls, so a passing registry 404 no longer fails a release, and a release tag counts as free only after five "not found" answers in a row - branch: hotfix/ghcr-manifest-retry
- BugFixed(root): the e2e baseline snapshot (`scripts/e2e-snapshot.sh take`) tries again when the API reconnects before the copy, so `pnpm smoke` no longer stops there - branch: hotfix/ghcr-manifest-retry
- BugFixed(e2e): the schema builder pointer case keeps its drop target inside the viewport and reads the field from `skills`, the footer check accepts the year of the server's clock (UTC) at new year, and the card screens walk has a 90 s limit; the test map is rebuilt from a coverage run of all 119 specs - branch: hotfix/ghcr-manifest-retry

## 0.15.1 (2027-01-01)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.15.1  |
| cms-api       | 0.14.1  |
| cms-admin     | 0.14.1  |
| web           | 0.14.2  |

- Feature(cms-api, cms-admin, e2e): the audit log records each session refresh (`auth.refreshed`) and each end of a reviewer session (`reviewer.session_ended`), records only document reads and refused requests of a reviewer, names a reviewer whose account is gone by its session instead of "Deleted account", and shows the request of a reviewer row with "Refused" when it was refused; the page opens with 10 rows, the target and sign-in method move to the row detail, and the raw IP is no longer shown or answered (docs/flows/security-audit/SPEC.md D40) - branch: feature/audit-log-fixes

## 0.15.0 (2026-12-31)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.15.0  |
| cms-api       | 0.14.0  |
| cms-admin     | 0.14.0  |
| web           | 0.14.1  |

- Break(cms-api, cms-admin, web, e2e): page metadata is one Next.js shaped JSON value per page (`metadata`, edited as JSON in cms-admin, served as JSON in GraphQL), with `hideSearchEngine` as its own switch; the metadata of every stored page is migrated to the new shape (migration 0043) and the old fields are removed, so callers must read `metadata` (docs/flows/public-site/SPEC.md) - branch: break/page-metadata-json
- Feature(cms-api, cms-admin, web, e2e): the audit log shows each entry's request context (columns), new filters, the changes made and a Sign-ins view linking each sign-in to its account's filtered log (docs/flows/security-audit/SPEC.md; migration in docs/apps/cms-api/patch-cms-api-unreleased.md) - branch: feature/audit-log-redesign
- BugFixed(cms-api): the Jest unit project loads the ESM-only packages used by sanitize-html, file-type and otplib (ts-jest transform in apps/cms-api/jest.config.cjs); no production change - branch: hotfix/htmlparser2-esm
- BugFixed(cms-api): the Jest integration project loads the ESM-only packages (the test scripts no longer set `--experimental-vm-modules`; a transformer turns the Prisma client's `import()` into `require()`); no production change - branch: hotfix/integration-esm
- Break(cms-api, cms-admin, web): the page-cv-a content type is removed (CV-A page, its API, schema and migration 0042 that drops its tables); every stored page-cv-a document is dropped, and callers must use page-cv-b (docs/apps/cms-api/patch-cms-api-unreleased.md) - branch: break/remove-cv-type-a

## 0.14.9 (2026-12-30)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.14.9  |
| cms-api       | 0.13.7  |
| cms-admin     | 0.13.1  |
| web           | 0.14.0  |

- Feature(cms-api, cms-admin, web): owners set each public page's search and sharing tags (docs/flows/about-me) - branch: feature/about-me
- Feature(cms-api, cms-admin): the reviewer entry dialog asks for the visitor's role (required, six choices) and the note about the visit is now optional; the owner's session log shows the role in its own column (RV-2, RV-14) - branch: feature/reviewer-visitor-role

## 0.14.8 (2026-12-28)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.14.8  |
| cms-api       | 0.13.6  |
| cms-admin     | 0.13.0  |
| web           | 0.13.8  |

- Feature(cms-admin, form-commons): clearer side menu (ADM-4): section titles on a chip instead of dividers, an icon on every first-level link, a light blue open page instead of the blue gradient, and a mark on a closed group that holds the open page - branch: feature/sidemenu-redesign
- Feature(cms-api, web, form-commons, cms-admin, ab-slider): richtext editor: the link dialog opens links in a new tab, an Insert media menu adds an upload, a library image or an external https image, and image galleries (2 images in two columns, 3 or more as a main image with a slider) are kept on save, shown in the editor and on the web through HTMLParser `parserOptions`, with the thumbnail strip 96 px high and the gallery code loaded only where a gallery is shown - branch: feature/richtext-editor
- Feature(cms-admin): the Unpublish item of the collection list row menu takes the destructive tone, like Delete (content-editing CE-22; task RTE-22) - branch: feature/richtext-editor
- BugFixed(form-commons): richtext toolbar no longer paints over the sticky document header - branch: fixed/richtext-toolbar-header-overlap
- BugFixed(root): CI format check builds ab-slider before the Tailwind stylesheet is read - branch: fixed/ci-format-build-ab-slider
- Feature(cms-admin, web, e2e): the reviewer entry sits above the sign-in form, so it stays on the first screen on short viewports (RV-1); a CV type B work experience without a company shows no company bar and no location - branch: feature/login-reviewer-entry

## 0.14.7 (2026-12-27)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.14.7  |
| cms-api       | 0.13.5  |
| cms-admin     | 0.12.6  |
| web           | 0.13.7  |

### New features

- Feature(cms-admin, form-commons): new cms-admin look from BoardUI with beUI motion (D37): theme `boardui` in place of `premium`, Inter font, restyled controls, dialogs and menus, buttons with their own pressed colour and a circle spinner while loading, inset sidebar panel, wider page column; list screens share one table with a header that stays in view, row hover and selection colours, matching loading rows and a bulk action bar that never moves the table; the status home, signed-out pages, document edit, file library, schema builder and account pages follow the same look, the file picker marks the attached file (on the profile page, the current avatar), and the schema builder no longer scrolls sideways on a phone. apps/web is unchanged. - `feature/admin-boardui-redesign`
- Feature(cms-api, cms-admin): the schema builder can delete a content type: it lists the tables first and the owner chooses to drop them or keep them in the database. - `feature/schema-manage`

### Changes

- Chore(cms-api, cms-admin, e2e): tests no longer depend on the number or the list of content types; adding or deleting a type needs no test change. - `feature/schema-manage`
- Chore(cms-api): saving a schema, and `content:generate`, write a SQL migration file only when the database changes; a label or option change updates `snapshot.json` alone. - `feature/schema-manage`
- Chore(root): the README screenshots show the new cms-admin look.
- Chore(e2e): restoring the baseline database no longer fails when cms-api reconnects during the restore.

### Bug fixes

- BugFixed(cms-admin): text typed in a content document between Save (or Publish, Unpublish, Discard) and the reload of the draft is no longer lost: the fields are locked until the new draft is loaded. - `feature/admin-boardui-redesign`
- BugFixed(cms-admin): opening the schema builder by its address no longer logs a React `use()` error on the dev server. - `feature/admin-boardui-redesign`

## 0.14.6 (2026-12-24)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.14.6  |
| cms-api       | 0.13.4  |
| cms-admin     | 0.12.5  |
| web           | 0.13.6  |

- Feature(web): the CV-B toolbar has a "Featured project first" switch that puts the featured project above the work experience, on screen and in print; its label is the `featuredProjectFirst` key of `cv-common-text`. - branch: hotfix/publish-state-and-cv-b-order
- BugFixed(cms-admin): a document with richtext no longer counts as edited when it is only opened or just saved, so Publish is enabled after a save. - branch: hotfix/publish-state-and-cv-b-order
- BugFixed(cms-admin): the collection list's bulk Publish and Unpublish are disabled when no selected document can take the action. - branch: hotfix/publish-state-and-cv-b-order

## 0.14.5 (2026-12-24)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.14.5  |
| cms-api       | 0.13.4  |
| cms-admin     | 0.12.4  |
| web           | 0.13.5  |

### Changes

- Feature(web): the CV-B role timeline is a line from the first to the last role of a company with a small solid square at each job title, and it is now printed too, also across a page break, with the PDF text order unchanged. - branch: feature/cv-b-print-timeline
- Feature(web): the CV-B featured project shows its repository link on the left and its live link on the right, on screen and in print. - branch: feature/cv-b-print-timeline
- Feature(web): the CV-B section titles on screen and the company names in print are larger, so neither looks smaller than a job title. - branch: feature/cv-b-print-timeline
- Feature(web): the printed CV-B page lists project technologies separated by commas, prints the skills at 10 pt, puts the featured project's period on the right and leaves more room above the project label. - branch: feature/cv-b-print-timeline
- Feature(web): the CV-B page shows Education after the featured project, so skills and work experience come first. - branch: feature/cv-b-print-timeline
- BugFixed(web): the printed CV-B page embeds static Inter files instead of a variable font, so every PDF reader keeps the spaces between bold words (name, job titles, section titles). - branch: feature/cv-b-print-timeline
- BugFixed(web): a CV-B skill shows its years with no space before the unit, `React (4y)`. - branch: feature/cv-b-print-timeline
- Chore(root): the README screenshots include the conflict dialog.

## 0.14.4 (2026-12-24)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.14.4  |
| cms-api       | 0.13.4  |
| cms-admin     | 0.12.4  |
| web           | 0.13.4  |

- Feature(cms-admin, cms-api): the conflict merge dialog marks the changed words on both sides (saved and mine styles, with a screen-reader prefix and count); presence heartbeat every 60 s, entries live 150 s. - `feature/conflict-word-highlight`
- Chore(e2e): the coverage map check runs a coverage run only for changes that can alter the map, on the related specs and the feature's specs.

## 0.14.3 (2026-12-23)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.14.3  |
| cms-api       | 0.13.3  |
| cms-admin     | 0.12.3  |
| web           | 0.13.3  |

- BugFixed(cms-api, cms-admin, web): high severity dependency advisories are fixed: `axios` 1.22.0 and `domutils` 4.1.2.
- Chore(root): CI runs the dependency audit on pushes to `develop` and `main`, not only on app tags.
- Chore(cms-api, cms-admin): clear the CI warnings: lint warnings in four spec files, and the Docker `SecretsUsedInArgOrEnv` check is skipped for the cms-admin image (the Turnstile site key is public). - `chore/ci-warnings`

## 0.14.2 (2026-12-23)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.14.2  |
| cms-api       | 0.13.2  |
| cms-admin     | 0.12.2  |
| web           | 0.13.2  |

- Chore(root): the README is rewritten for reviewers, with highlights, an architecture diagram, verified local run steps and a guided tour and new screenshots of the admin console.
- Chore(root): agent settings move to `AGENTS-SETUP.md`: the model of each dispatch (`models`), the commit question (`commit_ask`), session breaks (`session_break`) and the test tiers of each check (`test_tiers`); the values are the ones the agents used before - `chore/agent-settings`

## 0.14.1 (2026-12-22)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.14.1  |
| cms-api       | 0.13.1  |
| cms-admin     | 0.12.1  |
| web           | 0.13.1  |

- BugFixed(cms-admin): the collection list shows the load error with a retry, not an empty filter alert, when the list request fails with a 400 that is not a filter refusal (no filter applied, or no text message in the body)

## 0.14.0 (2026-12-22)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.14.0  |
| cms-api       | 0.13.0  |
| cms-admin     | 0.12.0  |
| web           | 0.13.0  |

- Feature(cms-admin, cms-api, form-commons): shared table pagination (rows per page, page select, Previous/Next) on every paged table; the collection list adds an ID column, a sortable Status column, a filter bar (AND/OR groups) and a row actions menu (Edit, Publish, Unpublish, Delete); the REST list accepts `id` and `publishState` as sort and filter keys.
- Feature(cms-admin, form-commons): the document edit page has a sticky panel header with the type's display name as the only title, Save, Publish and a More actions menu (Unpublish, Discard); the toast sits below the header at 375 px; dropdown menu items get a destructive variant
- BugFixed(cms-admin): a single type page with no form (a reviewer on an existing document, or a reader whose read returns 403) shows the neutral type title, not "Edit ..." or "New ..."
- Break(cms-api): the document routes without a kind segment (`/api/v1/documents/:slug...`, including `/documents/:slug/bulk/*`) are removed and answer the unknown-route `404`; use `/api/v1/documents/single/:slug...` and `/api/v1/documents/collection/:slug...`. GraphQL is unchanged
- Feature(cms-api): `GET /auth/me` and `PATCH /auth/me` add `rolePermissions` (`subject`, `action`, `writableFields` of the caller's own role; `[]` for the owner, none for a reviewer); every other key, including `permissions`, is unchanged
- Feature(ab-slider): new shared package `@abyss/ab-slider` with the slider engine (loop or bounded, drag and throw, wheel and keys, reduced motion), effect plugins (coverflow, focus, spring, stack, top card, virtual slides), the React `AbSlider` component and controls (dots, counter, autoplay, progress rings)
- Change(cms-api): the REST document list `GET /api/v1/documents/:slug` no longer returns component items (`components`) or component paths in `_maskedFields`, and skips the component queries; read them from the detail route. Only cms-admin uses the REST list. GraphQL list and single-type roots are unchanged
- Perf(cms-api): content root tables get partial indexes on `updated_at` (`<root>_draft_upd_idx`, `<root>_pub_upd_idx`, `(updated_at DESC NULLS LAST, id)`), the admin list's default order; migration `0039_sort_indexes` adds them to the existing tables
- Fix(web): CV type B print keeps the education period on the right edge, aligned with work experience and featured projects
- Fix(web): CV type B period chips share one colour (the work-experience role period no longer uses the primary tone)

## 0.13.2 (2026-12-19)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.13.2  |
| cms-api       | 0.12.2  |
| cms-admin     | 0.11.1  |
| web           | 0.12.0  |

- Fix(cms-admin): Reviewer Mode infinity loading when re-enter old page

## 0.13.1 (2026-12-19)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.13.1  |
| cms-api       | 0.12.2  |
| cms-admin     | 0.11.0  |
| web           | 0.12.0  |

- Fix(cms-api): a reviewer pass's expiry is computed from the same clock read as its creation time, so the 48 h pass lasts exactly its TTL (the integration spec was off by 1 ms) - no branch

## 0.13.0 (2026-12-19)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.13.0  |
| cms-api       | 0.12.1  |
| cms-admin     | 0.11.0  |
| web           | 0.12.0  |

- Chore(cms-api, cms-admin, web): DevOps - Docker base image `NODE_IMAGE` moves from node:24.18-alpine to node:24.24-alpine (Node 24.24.0 carries the Oct-Dec 2026 security releases); Node stays on major 24 - no branch
- Chore(cms-admin): DevOps - runtime nginx image `NGINX_IMAGE` moves from nginx-unprivileged 1.30.7-alpine to 1.30.9-alpine (latest 1.30.x stable) - no branch
- Fix(cms-admin): the StripTrailingSlashes parity test reads web's helper at `src/config/http/` after the web folder split - no branch

- Fix(cms-api): the `ContentRepository` integration spec's expected registry slugs now include `en-vocab`, added by the English Vocabulary collection type - no branch

- Chore(cms-admin): source folders regrouped - `configs/` is `config/`, `libs/`, `utils/` and `apis/client/` are `lib/`, `assets/styles/` is `styles/`; no behaviour change - no branch
- Chore(web): source folders regrouped - `configs/` is `config/`, `libs/` and `utils/` merge into `lib/`; base-config's HTML renderer default is `src/lib/html-parser/**`; no behaviour change - no branch
- Chore(web): flat folders split by role - config/ (env, http, security, fallback, auth, contract), lib/ (security, text, page), views/cv (sections, contact), components/layouts (account, header, footer, shell), features session and auth (sign-in, cookie, state, login, email-code); the feature import rule also covers sub-folders; the safe-link helper moves to config/ so config no longer imports lib; the architecture tests move to test/architecture with a new import-layer test; three test files over 400 lines split - no behaviour change - no branch
- Chore(cms-admin): the auth, content, media and access features group their files into sub-folders by role and area, their `index.ts` facades unchanged; the feature boundary lint and architecture guard read sub-folders as one feature - no branch
- Chore(cms-admin): auth session files split into `session/store/` (slice, store fixture, selector) and `session/refresh/` (interceptor, cross-tab refresh, single flight) - no branch
- Chore(cms-admin): the schema-builder, document-edit, collection-list and api-tokens views group their files into sub-folders (canvas, dialogs, panels, rules, merge, bulk); the view import lint rule reads sub-folders of one view as local - no branch
- Chore(cms-admin): the large test files of the accounts, document-edit, collection-list, api-tokens, schema-builder and schema tree areas split by screen area, with their shared setup in `test/*.fixture`; the schema tree types move to `SchemaTree.model.ts` and the upload row to `UploadRow.tsx`; no behaviour change - no branch
- Chore(cms-admin): the architecture guard and the entry test move from `src/` to `test/architecture/`; a new import-layer test reads the import statements of each layer; one known import of a feature constant from a locale file is listed as an exception - no behaviour change - no branch
- Chore(cms-admin): the reviewer note limits move from features/reviewer to config/Reviewer.constants.ts, so the English copy no longer imports a feature; the architecture test has no exception left; the sign-in and affected-e2e docs point to config/ paths; a loop condition in the schema drag test no longer triggers a lint warning - no behaviour change - no branch

## 0.12.1 (2026-12-18)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.12.1  |
| cms-api       | 0.12.0  |
| cms-admin     | 0.10.0  |
| web           | 0.11.0  |

### New features

- cms-admin: the backups list loads when the page opens (no check button) and shows 10 backups per page (owner and reviewer).
- web: one HTML renderer, `HTMLParser`, now renders every HTML string the web shows (rich text, CMS content); the old Richtext component and sanitizer are removed. base-config: new lint rule `abyss/html-rendering` (D34) forbids rendering HTML any other way.
- cms-api: new collection type `en-vocab` (English Vocabulary): headword, part of speech, optional CEFR level (A1-C2), IPA, Vietnamese meaning, English definition, note, repeatable same-root words and common phrases. Migration `0038_content.sql`; import batches in `apps/cms-api/content/imports/en-vocab/` (348 entries, 50 per bulk request).
- Feature(cms-admin): reviewer session reads and the sign-in entry status are kept for 5 minutes, so reopening a screen within that time sends no new request; a closed or off entry hides the button at once. - branch: feature/reviewer-read-cache

### Changes

- e2e: the full suite is no longer run at feature close (no agent starts it); the user runs it by hand on the dev or smoke stack, with the steps in `apps/e2e/README.md` ("Run the full suite by hand"). The feature checks run tiers 1 and 2 only.
- cms-api: `POST /api/v1/test-support/rate-limits/reset` (test stacks only: `ALLOW_LOGIN_RATE_LIMIT_OVERRIDE=smoke`, never production) clears the rate-limit counters, the cached account and role versions and the 2FA challenge counters.
- e2e: each spec declares its setup with `declareSpecSetup({ limited })`. It starts from a baseline snapshot of the database (and the dev stack's media folder), taken once after the stack is seeded, and resets the test-support state when `limited` is set. Data a test creates is removed by `ownData`. The cms-api restart after each rate-limited spec is gone, and so is `scripts/dev-stack.sh api-restart`.
- e2e: the web scroll helper, the font loader and the query client name the specs or the web shell that exercise them in `answers.json`.
- e2e: the remaining app shell, API bootstrap, config and smoke seed files are answered in `answers.json`: shell specs, named specs, the full suite where every screen depends on them, or ignored with the reason. No e2e checks the web security headers yet.
- e2e: the web root and CV layouts and the error boundaries name the web shell in `answers.json`; no e2e spec renders the error boundaries yet.
- e2e: the web layout components (`components/layouts`) and the web 404 page name the specs that test them in `answers.json`.
- e2e: the web health routes and the robots and sitemap handlers name the specs that request them in `answers.json`.
- e2e: the web BFF route handlers (`apps/web/src/app/api/**/route.ts`) name the specs that call them in `answers.json`.
- e2e: web route pages (`apps/web/src/app/**/page.tsx`) map to the views and features they render; the selector runs the module's own spec when a module has no flow (answers with `modules` now go through the same check).
- e2e: shared code outside the module folders (API clients, constants, helpers) is listed in the modules it reaches through its importers; the admin axios client is named in `answers.json` with the modules that take it.
- e2e: the affected selection maps each locale file `configs/locales/en/<Screen>.ts` to the modules that read its screen (`build-lists.mjs`, `select.mjs`); before, a change to a locale file selected no spec.
- e2e: `src/SpecSetup.contract.test.ts` (run by `pnpm test:unit`) fails when a spec file does not import and call `declareSpecSetup({ limited: true|false })` exactly once at the top level, or imports another spec.
- e2e: `ContentDefaults` (the fixture type it needed was not in the repo) and `MediaLibraryEdges` (its limited account now comes from the spec itself) are rewritten on the same contract. Tests of the `en-vocab` type are added to the nav expectation of `FeatureRegistry`.
- e2e: the affected selection reads the coverage run through `apps/e2e/affected/spec-source-files.json`, built by `scripts/e2e-coverage/spec-source.mjs`: the source files each spec runs, the `apps/e2e/src` helpers it imports, the files no spec runs (`noSpec`), and `--check` reports the files that changed since the run.
- e2e: the coverage run (`scripts/e2e-coverage/run-coverage.mjs`) measures cms-api and web server code, the browser code, and every cms-api module loaded at startup (its require cache, through the hook's `/modules`), with a fresh API for each spec; it updates only the specs it runs in `.e2e-coverage/by-spec.json`.
- e2e: `apps/e2e/affected/hidden-channels.json` registers the couplings the import graph cannot see (storage keys, BroadcastChannel, GraphQL field lists, env keys); `select.mjs` checks each one and selects its specs.
- e2e: `apps/e2e/affected/spec-declared-files.json` lists files a spec renders that coverage cannot record; `ReviewerConsole` declares `RichtextView.tsx`.
- e2e: `*.fixture.*` files outside `apps/e2e` count as test code, so changing one selects no spec.
- e2e: the cms-api `cli/` commands are answered in `answers.json`: the seed command runs the full suite; the seed account service and command run the 19 specs that sign in with the accounts the stack seeds; the 2FA reset, content migrate, content generate and print commands are ignored.
- e2e: `select.mjs` also accepts the spec files under `tests/` that are not `*.e2e.spec.ts` (`Constants.contract.spec.ts`), and an answer can name one; `PublicConstants.contract.ts` selects that spec.
- e2e: `select.mjs --base <ref>` (or `--files`) selects from the phase: the files changed in the commits since `<ref>` that still exist, each source file selecting the specs that ran it in `spec-source-files.json`; a source file the map does not know stops the selection (exit 2) until it is answered in `answers.json`. Hidden-channel flows are not added in this mode.

## 0.12.0 (2026-12-17)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.12.0  |
| cms-api       | 0.11.0  |
| cms-admin     | 0.9.0   |
| web           | 0.10.0  |

### Changes

- repo: `scripts/release.sh` no longer versions or tags `e2e`; `bump` moves the Unreleased entries under the new `## <version> (<date>)` heading with a version table and commits the release (`chore(root): release <version>`), refused when Unreleased has no entries; new `publish` pushes the app tags of HEAD on `main`, at most three per push, deployed apps first; `tag` points to `publish`; `bump` with no arguments opens an arrow-key picker in a terminal (apps by space, then the level of the repo and of each chosen app), like changesets; an app with no commits since its last app tag cannot be picked (also refused for typed answers and `--app`); typed answers from a pipe still work, and flags still work. The `release-tag` skill was removed earlier (71d8b02).

## 0.11.0 (2026-12-14)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.11.0  |
| cms-api       | 0.10.0  |
| cms-admin     | 0.8.0   |
| web           | 0.9.0   |
| e2e           | 0.2.4   |

### New features

- Feature(cms-admin): every cms-admin response sends `Permissions-Policy` and `X-Frame-Options: DENY`, the values web already sends - branch: feature/admin-security-headers

- Feature(cms-api): reviewer console access: a 48 h reviewer pass kept in an HttpOnly cookie, 5 reviewer seats (2 per IP) released 5 min after a session ends, a deny-by-default read-only gate on reviewer routes, reviewer views without internal data, placeholders for every media file, the `backups` subject, and a reviewer role that starts empty - branch: feature/reviewer-console
- Feature(cms-admin): a visitor enters a read-only console from the sign-in page with a note and a human check, sees only the screens the owner granted the reviewer role, and the owner reads each session's note and seat state in the reviewer session log - branch: feature/reviewer-console
- Feature(form-commons): the `reviewer-enter` form id and an optional `tools` list for `RichtextInput` - branch: feature/reviewer-console

### Changes

- cms-api: the reviewer role starts empty and takes read rows only (content, media, roles, accounts, backups); new `backups` subject; the reviewer entry and token answers carry `readableSubjects` (migration `20261212090000_reviewer_role_empty` deletes the old reviewer rows).
- cms-api: owner switch-off of reviewer access keeps each session's real end time and frees the seats through the new `reviewer_sessions.seat_released_at` column (migration `20261213090000_reviewer_session_seat_released`; no back-dated end times).
- cms-api: spec: reviewer RV-7: on a route closed to reviewers, an unparsable or oversized JSON body may answer `400` / `413` (fixed parser message) before `403 REVIEWER_READ_ONLY`, because the body parser runs before the reviewer gate; nothing else runs. No API change.
- web: CV type B print layout: the print table repeats its top and bottom gap on every page, the print font is Inter, and the skill group name is free text (cms-api migrations 0035-0037).
- web: on the CV-B page, the projects of a role are headed by one small subheading (the `project` label) instead of a capitals badge on every project card.
- web: a CV-B work project shows its name, team size and live link on one title line.
- web: the live link of a CV-B work project has the `webLink` label before its address, as on the featured project.
- web: on the CV-B page, a project with a team size of 1 shows the new `soloProject` label of `cv-common-text` instead of the team size.
- web: each CV-B skill group is one row, `<group>:` followed by its skills as comma-separated text; the experience is written without a space before its unit (`React (4y)`).
- web: fixed the CV-B print: the role timeline line now breaks with its content across pages, and the skill group column is as wide as on screen.
- web: the CV-B featured project shows its role beside its name; the context stays on the line below.
- web: the printed CV-B page uses a slightly tighter line height (1.35); the screen is unchanged.
- web: a CV-B education shows its institution and degree on one line (`institution | degree`), and a language is written `language (level)`; the `·` separator is gone.
- web: the printed CV-B page uses the Inter font and no section heading icons, so an ATS reads its text correctly; the screen is unchanged.
- web: the printed CV-B page has larger section headings, smaller company and featured project names, and no dots before a company or a job title.
- web: the printed CV-B header has the name, position and contacts in one column beside the photo, so an ATS reads the full name and position before the contacts; link and location icons are not printed.
- web: the printed CV-B page has more space between the header and the first section.
- web: fixed the CV-B print at a page break: a work project is printed without its card box, so no empty bordered area is left at a page break, its technology tags are no longer left alone, and the role timeline line is not printed.
- web: the printed CV-B page has tighter space above and inside each section heading, so more fits on a page.
- web: the printed CV-B header writes a text label before each contact instead of an icon, so an ATS reads which value is which.
- web: on the printed CV-B page the education period follows the degree and the featured project links sit side by side on the left, so an ATS that reads by position keeps them in order.
- web: fixed the text order of the printed CV-B PDF: bullets and roles are no longer written after the rest of the page, so an ATS reads them under their own job and project; each skill group name stays on one line and the education period aligns with its line.
- web: the CV-B page, on screen and in print, marks the projects of a role with a clearer subheading (capitals, primary colour, a rule beside it).
- Break(cms-api): the owner:bootstrap CLI and the OWNER_EMAIL / OWNER_DISPLAY_NAME keys are removed; POST /setup/owner is the only way to create the owner, and the owner.created audit row has channel setup_page only - branch: break/remove-owner-cli
- Break(scripts): the stack owner is created through the setup route instead of the removed owner CLI.
- Break(cms-api): sensitive fields are masked by default on type-specific read rows with no field list for public, guest and reviewer; a row condition on a sensitive field is refused on save and grants nothing when stored, so stored rows with such a condition grant nothing after deploy; stored null type rows are not migrated, so owners must name the fields after deploy - branch: break/masking-default

### Bug fixes

- cms-api: a reviewer request for a hidden content type answers 404.
- cms-api: an unparsable or oversized request body answers a fixed error instead of raw parser text or 500.
- cms-api: the production image boots (the body parser loads express from the Nest copy).
- cms-api: reviewer media views are allowlists and fail closed on unknown actor kinds.
- web, form-commons: the primary button shows its focus ring and the CV-B skill years are spaced.

### DevOps patches

- None in this release.

## 0.10.3 (2026-12-09)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.10.3  |
| cms-api       | 0.9.3   |
| cms-admin     | 0.7.2   |
| web           | 0.8.1   |
| e2e           | 0.2.3   |

### New features

- web: footer, not-found and consent text render as sanitized richtext.

### Changes

- Break(cms-api, web, cms-admin): the content types are renamed (CV profile, footer, page types); callers must read the new type names, and the owner should check custom roles after deploy - branch: break/content-type-rename
- cms-api: migration 0034 carries the rows of the renamed content types.
- web, cms-admin: the footer, CV pages, not-found and status pages read the renamed content types.

### Bug fixes

- cms-api: the `GET /auth/me` integration test expects `avatar: null` for an account with no avatar ([account-profile flow](docs/flows/account-profile/SPEC.md) AP-1).
- cms-api: cv-profile stays owner-only.

### DevOps patches

- None in this release.

## 0.10.2 (2026-12-08)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.10.2  |
| cms-api       | 0.9.2   |
| cms-admin     | 0.7.1   |
| web           | 0.8.0   |
| e2e           | 0.2.2   |

### New features

- None in this release.

### Changes

- release: releases tag apps only. `release.sh tag` creates `<app>@<version>` tags and no `v*` tag; CI releases from app tags, one app per tag.

### Bug fixes

- cms-api: the `GET /auth/me` integration test expects `avatar: null` for an account with no avatar ([account-profile flow](docs/flows/account-profile/SPEC.md) AP-1).
- scripts: `release.sh tag` no longer fails on an unbound `app_tags` when the list is empty.

### DevOps patches

- None in this release.

## 0.10.1 (2026-12-08)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.10.1  |
| cms-api       | 0.9.1   |
| cms-admin     | 0.7.1   |
| web           | 0.8.0   |
| e2e           | 0.2.2   |

### Bug fixes

- cms-api: the `GET /auth/me` integration test expects `avatar: null` for an account with no avatar ([account-profile flow](docs/flows/account-profile/SPEC.md) AP-1).

### DevOps patches

- None in this release.

## 0.10.0 (2026-12-08)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.10.0  |
| cms-api       | 0.9.1   |
| cms-admin     | 0.7.1   |
| web           | 0.8.0   |
| e2e           | 0.2.2   |

### New features

- cms-api: S3 and R2 media storage, provider `s3` serving files by public URL ([media flow](docs/flows/media/SPEC.md) MU-12 to MU-14).
- web: optional `WEB_MEDIA_ORIGIN` accepts the S3 media origin for images ([media flow](docs/flows/media/SPEC.md) MU-15).
- cms-admin: optional `CSP_MEDIA_IMG_SRC` accepts the S3 media origin in the CSP ([media flow](docs/flows/media/SPEC.md) MU-15).
- web: optional `WEB_GTM_ID` loads Google Tag Manager only after the visitor accepts the consent banner (PS-14, PS-15).
- cms-api: single type `module-consent` holds the consent banner text, added by migration.
- web: site light and dark theme with a theme button, restyled header, footer, floating quick links and back to top (WEB-14, PS-16 to PS-18).
- cms-api: single type `module-footer` holds the site footer text and links, added by migration.
- cms-api: `GET /auth/me` returns the account avatar; `PATCH /auth/me` sets or removes it.
- cms-admin: change and remove the account avatar on the profile page; the avatar shows in the user menu, with an initials fallback.
- web: the account avatar menu in the site header, shown only from an allowed image origin.
- cms-admin, web: a JSON code editor (`JsonInput`) on bulk create and schema import.

### Changes

- form-commons: `pnpm lint` passes again; the opt-in `autoFocus` prop of `JsonInput` and `JsonCodeEditor` and the line-count effect of `CodeTextarea` carry a reasoned lint exemption, no behaviour change.
- root: the dependency audit runs only on release tag runs and in `release-tag`; a release tag run publishes no image while the repo checks fail.
- docs: S3-compatible media storage becomes the spec (request 2026-12-06, media MU-12 to MU-15): a provider `s3` for AWS S3 and Cloudflare R2 serving files from a public URL; D12 amended; questions Q-S3-1 to Q-S3-10 answered by the user 2026-12-06 as recommended and moved into the D12 decision table.
- docs: Google Tag Manager with analytics consent becomes the spec (user 2026-12-07, public-site PS-14, PS-15): optional `WEB_GTM_ID`, no tag on `/cv`, Google sources in the web CSP only where the tag is on, a consent banner from the new `module-consent` type with nothing sent to Google before Accept; D17 amended; criterion 25 amended, criterion 33 added; Q-GTM2 to Q-GTM13 answered by the user 2026-12-07.

### Bug fixes

- root: cross-spawn refreshed to 7.1.2 (GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f).
- cms-admin: react-router 8.5.3 (GHSA-2rq8-3rm6-2w8f, GHSA-qhgm-jj2j-75wj).
- web: dompurify 3.5.1 (GHSA-hrxw-jjj6-2g2j).
- cms-admin: the avatar buttons are decided from the permissions of the account.
- cms-admin, form-commons: the code editor is focused from its label and on dialog open.

### DevOps patches

- cms-api: [patch-cms-api-0.10.0.md](docs/apps/cms-api/patch-cms-api-0.10.0.md); web: [patch-web-0.10.0.md](docs/apps/web/patch-web-0.10.0.md); cms-admin: [patch-cms-admin-0.10.0.md](docs/apps/cms-admin/patch-cms-admin-0.10.0.md); bucket setup: [media-storage.md](docs/deployments/media-storage.md).

## 0.9.0 (2026-12-05)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.9.0   |
| cms-api       | 0.9.0   |
| cms-admin     | 0.7.0   |
| web           | 0.7.0   |
| e2e           | 0.2.1   |

### New features

- cms-api: a `media` field may limit the file kinds it takes with `allowedKinds` (`image`, `pdf`, `video`, `audio`; default all kinds; metadata only, MU-10); `GET /content-types` reports it on a field that sets it; a document write whose media field holds a file of a kind the field does not allow is refused with `DOCUMENT_INVALID` (Q-MP6); `GET /media` takes a repeatable `kind` filter; cms-admin: the schema builder's media field has an "Allowed file types" setting, the field's picker lists only the allowed kinds with its kind filters limited to them, and its upload dialog refuses a file of another kind
- cms-api, cms-admin: audio files (`mp3`, `m4a`, `wav`, `ogg`, up to 50 MB) are accepted in the media library (the API allowlist and the cms-admin allowlist mirror; the cms-admin upload and filter screens accept audio, with kind icons and badges for audio and PDF files and one M4A option in the type filter).
- cms-admin: kind icons and badges for audio and PDF files in the media grid (MU-11).
- cms-api: the schema builder save can delete fields after the owner confirms: `POST /content-types/schema-save` takes the optional `destructive` confirmation, "Delete now" (`apply`) or "Delete from schema only" (`schema-only`), and the 409 lists each change with its `kind` and `schemaOnlyAllowed` (SB-22, CM-16).

### Changes

- cms-api: Cloudinary uploads carry the stored file name as display name and `CLOUDINARY_FOLDER` as asset folder (never part of the public id); the public id is the storage key alone (`<key>.pdf` for a PDF). Release note: assets uploaded before this release keep their folder public id, are not deleted or purged by the app and are removed by hand in the Cloudinary console.
- docs: media storage provider and file kinds become the spec (request 2026-12-05, media MU-6 to MU-11): Cloudinary uploads carry the stored file name as display name and `CLOUDINARY_FOLDER` as asset folder, the public id is the storage key alone, audio files (`mp3`, `m4a`, `wav`, `ogg`, 50 MB) are allowed, a `media` field may limit its file kinds (`allowedKinds`, default all), and files without a thumbnail show a kind icon and badge; D12 amended; questions Q-MP1 to Q-MP6 answered by the user; the media flow also names cms-admin `features/content`, which hands the field's `allowedKinds` to the media field.
- web: the CV B views move from `views/cv-b` to `views/cv-type-b` (part folders `header`, `section`, `toolbar`, `featured-project`, `work-experiences`); the `/cv/b` route and the `api/v1/cv/b` route import it from there; `features/cv` reads the shared labels as one key-to-text record (`cvCommonText.text`) instead of one field per label.
- cms-api: `page-cv-b` has `position` instead of `headline` and `showAvatar`, and its skills are groups (`skillGroup` with a `name` option and a repeatable `skill` of `name` and `experience` in years); migrations `0027`, `0028`, `0029` and `0031` (`0031` renames `page_cv_b__skill` to `page_cv_b__skill_group` and adds `page_cv_b__skill_group__skill`); `header` nav items show their `title` (`0030_header_update`, no DDL). Release note (Q-CBU1): this release drops every stored CV-B headline, show-avatar value, skill group and experience; afterwards the owner re-enters `position` and the skills in cms-admin and deletes the old group rows (named after single skills). Release note (PS-3): migrations `0025` and `0026` (the `cv-common-text` labels moved into the one `text` field, no data step) drop every stored CV label; the owner re-enters them in cms-admin.
- web: the CV B page shows the `position`, groups skills by group name with the experience in years (the new label key `years`), keeps the order Summary, Education, Skills, Work experience, Featured project, Languages and starts with the photo on and the dark header; the import guards of the CV B views are restored.
- cms-admin: the media delete confirm text is plain `Delete`.
- cms-api: the `cv-common-text` schema keeps its labels in one `text` field (schema, `schema.graphql`, `snapshot.json`, migrations `0025_cv_common_text_update` and `0026_cv_common_text_update`).
- dev stack: `pnpm dev:stack` starts cms-api with an empty `TURNSTILE_EXPECTED_HOSTNAME`, so the owner sign-in with the test Turnstile secret no longer fails on a hostname set in the shell or `apps/cms-api/.env.local` (DevOps).
- docs: the schema builder save accepts destructive changes after the owner confirms them (request 2026-12-01): a `409 SCHEMA_SAVE_DESTRUCTIVE` opens the "This save deletes data" dialog, where the owner chooses "Delete now" (the migration drops the columns and tables when applied, as `--allow-destructive`) or "Delete from schema only" (columns and tables stay in the database, recorded as kept in `snapshot.json`); the save body gains the optional `destructive` confirmation, the 409 gains `kind` per change and `schemaOnlyAllowed`; no backup step at save or migrate time (new SB-22, CM-16; SB-17, SB-18, D24, D10 amended; Q-SBD1..Q-SBD4 answered, Q-SBS4 superseded; Q-SBD5, Q-SBD6 answered).
- docs: the CV-B content changes made by the owner's schema save of 2026-12-02 become the spec (request 2026-12-04): `page-cv-b` has `position` instead of `headline`, no `showAvatar`, and skills in groups (`skillGroup` with an enumeration `name` and repeatable `items` of `name` and `experience` in years); the page starts with the photo on and the dark header and shows Summary, Education, Skills, Work experience, Featured project, Languages; the `cv-common-text` labels are keys of its `text` record, the toolbar keys are `showAvatar`, `headerStyle` and `printColor`, and the new key `years` follows a skill's experience; the skill dot rule is kept; the stored headline, show-avatar value and skills are lost without a data step (PS-3, PS-9, PS-10, PS-13 amended; Q-CBU1..Q-CBU4 answered as recommended).

### Bug fixes

- cms-admin: for a non-owner, the schema builder page shows only the title and the forbidden message, with no owner intro, and no longer sends `GET /content-types/schema-save`; `useSchemaSaveStatus` takes an optional `isActive`.
- cms-admin: the upload dialog hint shows only the size limits of the allowed kinds.
- cms-admin: the destructive schema save dialog uses a neutral intro, and its save actions are defined once.
- cms-admin: the richtext field's loading placeholder has a bounded height.
- cms-api: the media type filter matches every allowlisted type of a file format.
- web: the CV-B header name is read from the profile.
- e2e: the media attach PDF selector is fixed; the destructive save cleanup is skipped when its test is skipped; the CV-B heading test expects the profile name.

### DevOps patches

- None in this release.

## 0.8.0 (2026-11-30)

| App / package | Version |
| ------------- | ------- |
| repo          | 0.8.0   |
| cms-api       | 0.8.0   |
| cms-admin     | 0.6.1   |
| web           | 0.6.0   |
| e2e           | 0.2.1   |

### New features

- cms-api: the schema builder opens a type from the schema folder (`GET /content-types/schema-save/files` and `/files/:slug`, owner only, save switch on) and saves it over its own file, and a new type stays in `update` mode after its first save (SB-20, SB-21, SB-17).

### Changes

- docs: the CV-B page `/cv/b/<documentId>` is rebuilt after the review mockup `uiux/cv-type-b-preview.html` (request 2026-11-30): an owner toolbar (photo, dark header, black-and-white screen preview, print; no schema JSON view), a white sheet with a light or dark header band, section bands with icons, skill and language pills, roles grouped under their company on a timeline, project cards; role projects gain an optional `liveLink` and `cv-common-text` five optional labels; PS-9 ATS rules 1 to 4 and its print rules relaxed for the new look, letter spacing still banned (new PS-13; PS-9, PS-3 amended; Q-CVR1..Q-CVR8 answered as recommended).
- docs: the web header bar shows the main sections (Home, Portfolio, Blog, Knowledge) as flat `header.navs` entries, marks the current page, is sticky and `max-w-5xl` (request 2026-11-30; new PS-12, Q-HB1..Q-HB4 open); no change to the `header` data or the query.
- cms-admin: the schema builder error text for a schema folder that cannot be read now reads "The schema folder could not be read. Check the schema files and try again." (request 2026-11-30).
- docs: open an existing schema in the schema builder (request 2026-11-30): with the save switch on, the page gets "Open schema", which lists and loads a type from the schema folder through the new owner-only read routes `GET /api/v1/content-types/schema-save/files` and `/files/:slug`; an opened type keeps its slug and is saved over its own file in `update` mode, as is a new type after its first save (SB-20, SB-21; SB-2, SB-3, SB-8, SB-13, SB-17 and D24 amended; Q-SBO1..Q-SBO4 answered as recommended).
- docs: new decision D28 (untrusted input): cms-api is the one trust boundary for every form field of cms-admin and web; every input is capped, U+0000 and lone surrogates are refused, each sink (SQL, HTML, links, email, logs) keeps its guard, refusals never answer `500` or echo the value; new input inventory and probe set; global rules "Untrusted input (D28)", acceptance criterion 32, canonical values "Input caps".

### Bug fixes

- cms-admin: a long header of a repeatable component item stays on one line, ends in an ellipsis and no longer pushes the move buttons out of the item (CE-7).
- web: keep the CV-B print contact links on one line and fill the brand icons.
- web: align the active row text in the mobile nav drawer.
- cms-api: cap the schema file slug length at 100.
- e2e: the schema open-and-reopen spec restores its generated file through `restoreTrackedFiles` in `SmokeDatabase.client.ts` instead of importing `node:child_process`, and the XSS probe flag has no leading underscore, so root `pnpm lint` passes (FX3).
- e2e: the CSP watch fixture no longer uses a leading-underscore window property, so `no-underscore-dangle` no longer flags it (FX2).

### DevOps patches

- None in this release.

## 0.7.0 (2026-11-30)

| App / package | Version           |
| ------------- | ----------------- |
| repo          | 0.7.0             |
| cms-api       | 0.7.0             |
| cms-admin     | 0.6.0             |
| web           | 0.5.1             |
| e2e           | 0.2.0 (unchanged) |

### New features

- web, cms-admin: the D27 app icon set (`favicon.ico`, `icon.png`, `apple-touch-icon.png`) and its head links. The web header bar shows the CMS `header.appIcon` when it is a usable https image on the Cloudinary origin, else the static icon.

- cms-api, cms-admin: save a built content type into the schema folder behind `SCHEMA_SAVE_ENABLED` (off by default, refused in production): owner-only `GET` and `POST /api/v1/content-types/schema-save` write the schema file, the next migration with its snapshot and `content/schema.graphql` all or nothing (SB-15..SB-19); content types live in `content/schemas/<slug>/schema.json` (CM-15). The cms-api routes are in; the cms-admin page follows.

- agents: independent bug fixes. `request-validator` adds route `fix` for a tier 1 verifiable bug (no feature needed); `manager` runs it in `.agent-state/fixes/FX<n>/` with one builder, no qc, then the commit gate and a line in `archive/fixes.md`.

### Changes

- docs: the app icon (user 2026-11-30): D27 adds one icon set (`favicon.ico`, `icon.png`, `apple-touch-icon.png`) for web and cms-admin; the public-site spec adds PS-11, the web header bar icon from the CMS `header.appIcon` with the static icon as fallback, and PS-4 serves the new favicon set; the cms-admin spec adds ADM-13, its favicon and bar mark (Q-AI1..Q-AI7 answered by the user 2026-11-30).

- docs: the schema-builder spec adds saving a built type into the schema folder behind the cms-api switch `SCHEMA_SAVE_ENABLED` (off by default, refused in production): SB-15..SB-19, D24 amended, answers Q-SBS1..Q-SBS7 (user 2026-11-29); the content-modeling spec adds CM-15, one folder per content type (`content/schemas/<slug>/schema.json`, the 9 flat files move); the content-modeling and public-site flows, the API contract, the schema builder values and the project structure and command references follow.

### Bug fixes

- cms-api: refuse a schema save that would write through a symbolic link; list the schema-save routes in the route snapshot and test guest access.

- cms-admin, form-commons: wrap saved file paths, valid alert markup, save-aware intro.

- cms-admin: `SchemaJson.rules.test.ts` expects `page-cv-b.json` in the repository schema list.

### DevOps patches

- None in this release.

## 0.6.0 (2026-11-29)

Repo 0.6.0; cms-api 0.6.0, cms-admin 0.5.0, web 0.5.0, e2e 0.2.0: both CV pages (`page-cv-a`, and the new `page-cv-b`) show every value only to the signed-in owner, a link-only content type option, the affected-e2e selector (`pnpm e2e:affected`), and the editor account on the dev and smoke stacks.

### Versions

| Part                  | Version | Changed in this release |
| --------------------- | ------- | ----------------------- |
| repo                  | 0.6.0   | yes                     |
| `@abyss/cms-api`      | 0.6.0   | yes                     |
| `@abyss/cms-admin`    | 0.5.0   | yes                     |
| `@abyss/web`          | 0.5.0   | yes                     |
| `@abyss/base-config`  | 0.1.0   | no                      |
| `@abyss/form-commons` | 0.1.0   | no                      |
| e2e                   | 0.2.0   | yes                     |

### New features

- cms-api: the `page-cv-b` content type, with one featured project, named projects under each role, the `profile` contact line and a photo the CV can hide; `cv-common-text` gains `featuredProject`.
- cms-api: `page-cv-a`, `page-cv-b` and `profile` are owner-only: the `*` wildcard no longer covers them, only a row naming the slug grants them.
- cms-api: a content type accepts the `linkOnly` option; `page-cv-a` sets it; a read-only actor gets `403 DOCUMENT_LIST_NOT_ALLOWED` on its list.
- cms-api: `seed:account --role editor` creates an editor account.
- cms-admin: the schema builder import and export keep `linkOnly`.
- web: the owner-only CV-A and CV-B pages read through the BFF for the signed-in owner; CV-B adds the header, summary, featured project, skills, work experience, education and languages.
- web: owner sign-in seals the role in the web session.
- e2e: `pnpm e2e:affected [--base <ref>] [--list]` runs the Chromium specs a change can affect.
- scripts: the dev and smoke stacks seed the e2e editor account and the `page-cv-b` content; stack start checks that the content token cannot list a CV.

### Changes

- web: the CV BFF answers `/api/v1/cv/<documentId>` and `/api/v1/cv/b/<documentId>`, errors included, carry `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet` as an extra safeguard (public-site PS-5); the other `/api/*` routes do not.
- e2e: spec: new flow `affected-e2e` (AE-1..AE-11, D26): `pnpm e2e:affected [--base <ref>] [--list]` selects the Chromium e2e specs a change can affect by a script that walks the code graph's import edges back from the changed files, one seen set, until a round finds no new file, maps the files to specs by spec path, module flows and app tags, and widens to an app or the full suite by one config rule table; a cms-api change also adds the cms-admin and web specs it reaches through a flow, the mirrored public constants, the GraphQL schema or the whole server (AE-10); the full suite stays the default and the fallback; once per feature, after its last task and before the feature checks, the full suite runs on the full stack to catch what the affected runs missed (AE-11, replaces the ADR 0022 "no final run" amendment); decisions Q-AE1..Q-AE5.
- e2e: spec: affected-e2e AE-6 rule 4 (user 2026-11-29): a changed `apps/e2e` file that rules 1 to 3 do not place and whose walk reaches no placed file runs the full suite, since no `@e2e` tag exists.
- web, cms-api: spec: public-site PS-9, a second link-only CV layout `page-cv-b` on `/cv/b/<documentId>` for HR review and ATS parsing: a new collection type with one featured project, named projects under each role, the `profile` contact line and a photo the CV can hide, with seed data built from the demo CVs; public-site PS-10: both CV pages show every value but only to the signed-in owner, every other visitor gets HTTP 404 (the first-run system-role defaults give `public`, `guest`, `reviewer`, `editor` and `admin` no permission on `page-cv-a`, `page-cv-b` or `profile`, with no change to any live role; the owner reads every value unmasked; the owner's browser reads the CV through the BFF; the CV mocks become seed data); `cv-common-text` gains `featuredProject`; web RULES "Page layout" 6 moves what both CV pages share into `features/cv`; decisions Q-CVB1..Q-CVB7; decisions Q-CVS1..Q-CVS3; open question Q-CVS4.
- web, cms-api: spec: public-site PS-10 revised (PLAN `cv-b`, user 2026-11-27): `page-cv-a`, `page-cv-b` and `profile` are owner-only content types that the `*` wildcard of a permission row never covers, so only a row naming the slug grants them; no permission row, seed or migration changes, but stored `*` grants of live custom roles and API tokens (the live `APP_API_TOKEN` included) stop reaching the three types (Q-CVS5); web RULES "BFF (D21)" 4, ADR 0018 point 5 and the sign-in flow let an account whose role is `owner` hold a web session, every other privileged account stays refused (Q-CVS6); Q-CVS4 answered: the CM-13 cms-api part is its own feature before the CV-B work.
- cms-api: spec: content-modeling CM-13 and acceptance criterion 31 follow the owner-only rule (cv-b reopen, user 2026-11-29, Q-CVB-R1, affected-e2e QI-3): `403 DOCUMENT_LIST_NOT_ALLOWED` answers only an actor that may read a link-only type but holds no write action on it; an actor with no read on the type gets the plain `403 FORBIDDEN` of any unreadable type, before the link-only rule, and reads no document by id; for `page-cv-a` that is anonymous, `guest`, `reviewer` and every actor without a row naming the slug. No API change.
- web: design: ADR 0028 (`DESIGN cv-b-layout`): a CV page render checks the owner from the role sealed in the web session cookie (no refresh, no cookie write, no cms-api call); what both CV pages share, the owner's BFF read and the session reload included, moves into `features/cv`; `/cv` gets its own `not-found.tsx`; the CV-B page is one ATS column with the featured project as the one tinted block; web RULES "Page layout" 6 and "Not-found pages" say so.
- scripts, cms-api: dev and smoke stacks seed an e2e editor account (`STACK_EDITOR_*`); `seed:account` accepts `--role editor`.
- web: the CV-A and CV-B pages share their code in `features/cv`.

### Bug fixes

- cms-admin: the "Create token" dialog no longer validates the name on blur, so an error appearing before the click can no longer move the Create button and swallow the click; an empty submit shows the name error and "Choose at least one permission." together (cvb-a-qc#4).
- cms-api: a `*` subject no longer covers the owner-only content types.
- web: the CV session reload guard holds across page loads; the CV page reloads after owner sign-in and reads the CV once.

### DevOps patches

- None.

## 0.5.0 (2026-11-27)

Repo 0.5.0; cms-api 0.5.0, cms-admin 0.4.0, e2e 0.1.3; web 0.4.1: repeatable component items collapse on page open and show a title and subtitle from the item's fields, and a refused save opens the items that hold the refused value.

### Versions

| Part                  | Version | Changed in this release |
| --------------------- | ------- | ----------------------- |
| repo                  | 0.5.0   | yes                     |
| `@abyss/cms-api`      | 0.5.0   | yes                     |
| `@abyss/cms-admin`    | 0.4.0   | yes                     |
| `@abyss/web`          | 0.4.1   | no                      |
| `@abyss/base-config`  | 0.1.0   | no                      |
| `@abyss/form-commons` | 0.1.0   | no                      |
| e2e                   | 0.1.3   | yes                     |

### New features

- cms-api: a repeatable component accepts and checks `titleField` and an optional `subtitleField`.
- cms-api: component views carry `titleField` and `subtitleField`.
- cms-api: `DOCUMENT_INVALID` details name the refused input path.
- cms-admin: repeatable component items collapse when the page opens, with page-level open state.
- cms-admin: item headers read `{position}: {title}{ - subtitle}` from `titleField` and `subtitleField`.
- cms-admin: the field properties popup has item title and subtitle selects.
- cms-admin: the schema builder tree keeps `titleField` and `subtitleField`.
- cms-admin: collapsed items holding a refused value open, and a refused save opens the items holding the refused field.

### Changes

- cms-api, cms-admin: spec: a repeatable component may name a `titleField` and an optional `subtitleField` (direct child fields of a one-line text form, metadata only); the document form collapses every repeatable component item when the page opens and shows each item as `{position}: {title}{ - subtitle}`, falling back to today's item title; the schema builder sets both keys and exports them; a refused document write (`DOCUMENT_INVALID`) names the refused input path in `details.path` so cms-admin opens the item that holds it (flows content-modeling CM-14, content-editing CE-6, CE-7, schema-builder SB-8, SB-12; user 2026-11-26).
- e2e: cover the item title fields in the document form, collapsed items and the title header on a document edit, and the item title and subtitle keys in the schema builder.

### Bug fixes

- None.

### DevOps patches

- None.

## 0.4.1 (2026-11-24)

Repo 0.4.1; cms-api and web 0.4.1, e2e 0.1.2; cms-admin 0.3.3: the health routes `/health`, `/health/live` and `/health/ready` on every app, in-cluster probes, and the status card reading cms-api's public `/health`.

### Versions

| Part                  | Version | Changed in this release |
| --------------------- | ------- | ----------------------- |
| repo                  | 0.4.1   | yes                     |
| `@abyss/cms-api`      | 0.4.1   | yes                     |
| `@abyss/cms-admin`    | 0.3.3   | yes                     |
| `@abyss/web`          | 0.4.1   | yes                     |
| `@abyss/base-config`  | 0.1.0   | no                      |
| `@abyss/form-commons` | 0.1.0   | no                      |
| e2e                   | 0.1.2   | yes                     |

### New features

- web: `GET /health` answers OneShield's uptime check; the image and smoke-stack health checks use it.
- web: serves `/health/live` and `/health/ready`.
- cms-admin: serves `/health`, `/health/live` and `/health/ready` from nginx; the status card reads cms-api's public `/health`.

### Changes

- web: spec: the web answers OneShield's uptime check `GET /health` on `<domain>` with 200 `{"status":"ok"}` from the web server alone (no cms-api call, no nonce CSP, not logged per check), in place of the not-found 404 it gets today; the web image and smoke-stack health checks move to `/health`, the Kubernetes probes stay TCP (flow public-site, PS-8; Q-HC1..Q-HC3 answered by the user 2026-11-23).
- cms-api, cms-admin: spec: cms-api health moves to `/health`, `/health/live`, `/health/ready` outside `/api/v1`; probes and callers follow ([cms-api SPEC](docs/apps/cms-api/SPEC.md) API-3).
- cms-api, cms-admin, web: `/health/live` and `/health/ready` on every app, in-cluster only; cms-admin needs `APP_API_ORIGIN`; probes move ([cms-api](docs/apps/cms-api/patch-cms-api-0.4.1.md), [cms-admin](docs/apps/cms-admin/patch-cms-admin-0.4.1.md), [web](docs/apps/web/patch-web-0.4.1.md)).
- cms-api, cms-admin, web: spec: every app serves `/health` and `/health/live` (app live, no dependency call) and `/health/ready` (cms-api: database; cms-admin and web: cms-api), with only `/health` public and `/health/live` and `/health/ready` reached in the cluster only (Traefik answers them with 403); the cms-admin status card reads cms-api's `/health`; cms-admin's nginx gets its own health routes and the required `APP_API_ORIGIN` key; liveness probes on `/health/live` for every app, readiness on `/health/ready` for cms-api and `/health/live` for web and cms-admin, with patch notes for web and cms-admin, in the same release as the health-routes change (global RULES "Health routes"; cms-api API-3, cms-admin ADM-12, public-site PS-8; user 2026-11-24).
- cms-api: every health answer sends `no-store`.
- e2e: cover the health live and ready routes.

### Bug fixes

- cms-admin: the health location regexes end with `\z`.
- cms-admin: the health routes entrypoint rejects a multi-line `APP_API_ORIGIN`.
- web: the proxy matcher has no capturing group.

### DevOps patches

- [cms-api](docs/apps/cms-api/patch-cms-api-0.4.1.md) patch 0.4.1 (probe paths, narrowed `api` route and `health-internal` router in one deploy commit with the new image).
- [cms-admin](docs/apps/cms-admin/patch-cms-admin-0.4.1.md) patch 0.4.1 (`APP_API_ORIGIN`, probes, NetworkPolicy rule in one deploy commit with the new image).
- [web](docs/apps/web/patch-web-0.4.1.md) patch 0.4.1 (probes from TCP to `/health/live` in one deploy commit with the new image).

## 0.4.0 (2026-11-23)

Repo 0.4.0; cms-api, web 0.4.0 and e2e 0.1.1; cms-admin kept: the print CV feature on the CV page, with its label field, tests and guards.

### Versions

| Part                  | Version | Changed in this release |
| --------------------- | ------- | ----------------------- |
| repo                  | 0.4.0   | yes                     |
| `@abyss/cms-api`      | 0.4.0   | yes                     |
| `@abyss/cms-admin`    | 0.3.2   | no                      |
| `@abyss/web`          | 0.4.0   | yes                     |
| `@abyss/base-config`  | 0.1.0   | no                      |
| `@abyss/form-commons` | 0.1.0   | no                      |
| e2e                   | 0.1.1   | yes                     |

### New features

- web: print button on the CV page `/cv/<documentId>`; it prints the CV on A4 without browser header and footer (browser print dialog, no new dependency).
- cms-api: new optional `print` field on `cv-common-text` (the print label).

### Changes

- web, cms-api: spec: a print button on the CV page `/cv/<documentId>` opens the browser's print dialog (`window.print()`, no new dependency) and prints, or saves as PDF, the CV in the print layout of the reference `apps/web/public/Middle-Frontend-Developer_HungNguyenHuy_CV.pdf` (A4, header band from the paper edge, no browser header or footer, no site header or controls, no `documentId` on paper or in the PDF title); the screen layout stays as it is; the label is the new optional `cv-common-text` field `print` (flow public-site, PS-7; Q-CP1..Q-CP6 answered by the user 2026-11-23; the PDFs in `apps/web/public/` are not committed there).
- web: spec: no text a visitor reads (BFF refusal messages, built-in texts, page texts) names the BFF; identifiers, `bff` folders, `BFF_*` error codes and env keys stay (app web, WEB-13; Q-BM1: the codes stay, a guard test only).
- web: guard tests fail when a BFF refusal message or built-in text names the BFF.
- e2e: print CV e2e spec and PDF checks; cms-admin and web checks aligned with the restyle and the new CV route.

### Bug fixes

None in this release.

### DevOps patches

None in this release.

## 0.3.2 (2026-11-22)

Repo 0.3.2 and cms-admin 0.3.2; cms-api, web, base-config, form-commons and e2e kept: the cms-admin image build fix (v0.3.1's image build failed).

### Versions

| Part                  | Version | Changed in this release |
| --------------------- | ------- | ----------------------- |
| repo                  | 0.3.2   | yes                     |
| `@abyss/cms-api`      | 0.3.0   | no                      |
| `@abyss/cms-admin`    | 0.3.2   | yes                     |
| `@abyss/web`          | 0.3.0   | no                      |
| `@abyss/base-config`  | 0.1.0   | no                      |
| `@abyss/form-commons` | 0.1.0   | no                      |
| e2e                   | 0.1.0   | no                      |

### New features

None.

### Changes

- cms-admin: nginx base image moved from `nginxinc/nginx-unprivileged` (archived on Docker Hub) to `nginx/nginx-unprivileged:1.30.7-alpine`, the maintained repo with the same 1.30.7 security upgrade.

### Bug fixes

- cms-admin: the image build failed in v0.3.1 because `nginxinc/nginx-unprivileged:1.30.7-alpine` does not exist on Docker Hub; the base image now comes from the maintained repo.

### DevOps patches

None in this release.

## 0.3.1 (2026-11-22)

Repo 0.3.1 and cms-admin 0.3.1; cms-api, web, base-config, form-commons and e2e kept: the nginx security upgrade of the cms-admin image.

### Versions

| Part                  | Version | Changed in this release |
| --------------------- | ------- | ----------------------- |
| repo                  | 0.3.1   | yes                     |
| `@abyss/cms-api`      | 0.3.0   | no                      |
| `@abyss/cms-admin`    | 0.3.1   | yes                     |
| `@abyss/web`          | 0.3.0   | no                      |
| `@abyss/base-config`  | 0.1.0   | no                      |
| `@abyss/form-commons` | 0.1.0   | no                      |
| e2e                   | 0.1.0   | no                      |

### New features

None.

### Changes

- cms-admin: nginx upgraded from 1.29 to 1.30.7 in the image (security fix for Nginx2root).

### Bug fixes

None.

### DevOps patches

None in this release.

## 0.3.0 (2026-11-20)

Repo 0.3.0, cms-api, cms-admin and web 0.3.0, e2e 0.1.0: the shared human check on the public auth forms, the CV pages on their own links, the header restructure, keep-me-signed-in sign-in, and the fixes since 0.2.0.

### Versions

| Part                  | Version | Changed in this release |
| --------------------- | ------- | ----------------------- |
| repo                  | 0.3.0   | yes                     |
| `@abyss/cms-api`      | 0.3.0   | yes                     |
| `@abyss/cms-admin`    | 0.3.0   | yes                     |
| `@abyss/web`          | 0.3.0   | yes                     |
| `@abyss/base-config`  | 0.1.0   | yes (version kept)      |
| `@abyss/form-commons` | 0.1.0   | yes (version kept)      |
| e2e                   | 0.1.0   | yes                     |

### New features

- form-commons: Turnstile kit (widget, hook, per-form reset) shared by web and cms-admin ([ADR 0027](docs/adr/0027-shared-human-check.md)).
- cms-api: human check (Turnstile) on six public routes: login, 2FA verify, email challenge, owner setup, password request-otp and reset (D25).
- cms-admin: human check on sign-in, 2FA, owner setup and password reset; new build arg `VITE_TURNSTILE_SITE_KEY`; CSP allows Turnstile.
- cms-api: `content:generate --data-step` carries data before destructive statements ([content-modeling](docs/flows/content-modeling/SPEC.md) CM-12).
- cms-api: remember-me at login; refresh tokens keep a 30-day lifetime when remembered, 12 hours otherwise.
- cms-admin: "keep me signed in" box on the sign-in form.
- web: "keep me signed in" box in the sign-in dialog, carried through the BFF login, the 2FA step and the sealed session.

### Changes

- root: `effect` pinned to 3.22.4 by a pnpm override (GHSA-7589-6fvf-x4pw, ReDoS; reached through Prisma's config loader and `@hookform/resolvers`).
- cms-api: `module-auth.openCms` dropped with a destructive content migration. Take a database backup before deploying.
- web: the BFF forwards `turnstileToken` to cms-api; `TURNSTILE_*` keys and `NEXT_PUBLIC_ADMIN_URL` and the "Open CMS" link removed.
- cms-api: `header` restructured and new `module-not-found` type; migration 0017 carries the data. Take a database backup before deploying.
- web: header and not-found page read the new fields; `public` nav entries show to everyone.
- cms-api: `page-cv-a` gets `languages` and `references` (`references.phone` sensitive), `cv-common-text` gets `phone`; migration 0018 only adds tables and a column.
- web: Next.js 16.4.2 → 16.4.6 (and `@next/eslint-plugin-next`): security patch.
- web: `/cv` redesigned after the CV print layout (header band, company bars, project panels, skills by level, languages, references) and prints on A4, readable in black and white.
- web: each CV renders on its own link-only page `/cv/<documentId>`, with no-index headers, `robots.txt` and a BFF path by id (public-site PS-5).
- web: the stored header `/cv` entry now leads to the not-found page; the owner shares `/cv/<documentId>` links instead.
- web: the header shows every entry to every visitor (`requiresRole` is no longer read by the web header); sub lists open on hover, focus and tap (on touch the first tap opens); an entry with sub entries and no link is a label; the fix round keeps sub lists in view and closes them on navigation (header-nav feature, commits fbba896c..6dc9b361).
- docs: content-modeling CM-12; public-site PS-1, PS-3, Q-PS4, Q-PS6, Q-PS2d.
- docs: shared human check D25 and ADR 0027 (cms-api verifies Turnstile for every public auth form), web WEB-12 (no reference to cms-admin), acceptance criteria 29 and 30; D17, D21, criterion 24 and public-site PS-3 amended.
- docs: public-site PS-5 (each CV on its own link-only page `/cv/<documentId>`, never crawled or indexed), content-modeling CM-13 (`linkOnly` type option), acceptance criterion 31; PS-1 (the web header reads no `requiresRole`), PS-2, PS-4, criterion 25 and web D21 amended.
- docs: public-site PS-6 (on a phone the header entries move into a side drawer opened by a menu button), Q-HN3; web WEB-3 amended (two built-in button names).

### Bug fixes

- cms-admin: reopening a single type from the side menu opens its saved document, not a new form; a create form no longer keeps another content type's values.
- cms-admin: the keep-me-signed-in box is unticked after a failed sign-in.
- web: the sign-in dialog validates on submit so the keep-me-signed-in box stays put; the anonymous CV stays visible when the signed-in refetch fails; the header sub menu closes on Escape and on navigation, and focus returns to the sign-in button when the dialog closes.

### DevOps patches

- [cms-api](docs/apps/cms-api/patch-cms-api-0.3.0.md), [cms-admin](docs/apps/cms-admin/patch-cms-admin-0.3.0.md) and [web](docs/apps/web/patch-web-0.3.0.md) patches 0.3.0 (secret, hosts, site key; release cms-api first).

## 0.2.0 (2026-11-18)

Repo 0.2.0, cms-api, cms-admin and web 0.2.0, e2e 0.0.3: schema builder field types and defaults, the premium admin look with toasts, the CV page on the web BFF path with new content types, remember-me sign-in and the fixes since 0.1.0.

### Versions

| Part                  | Version | Changed in this release |
| --------------------- | ------- | ----------------------- |
| repo                  | 0.2.0   | yes                     |
| `@abyss/cms-api`      | 0.2.0   | yes                     |
| `@abyss/cms-admin`    | 0.2.0   | yes                     |
| `@abyss/web`          | 0.2.0   | yes                     |
| `@abyss/base-config`  | 0.1.0   | yes (version kept)      |
| `@abyss/form-commons` | 0.1.0   | yes (version kept)      |
| e2e                   | 0.0.3   | yes                     |

### New features

- cms-api: new field types `biginteger`, `float`, `double`, `time`, `enumeration`, keys `unsigned` and `options`, GraphQL scalars `BigInt` and `Time`; document writes check `unsigned` and `options`, and the content type view lists `options`.
- cms-api: optional field key `default` on every type except `media` and `component`, checked like an API write of the field (richtext unchanged by the sanitizer); a default-only change writes a comment-only migration; `GET /content-types` field views carry it, in the API value form, only when set; the API never applies it (CM-11).
- cms-admin: schema builder Number, Datetime picker and Enum fields with a properties popup; JSON inputs with line numbers.
- cms-admin: schema builder groups single-line and multi-line text as one Text input field (Text editor label, Text type select), the properties popup sets a default value for a field, and a new document or component entry starts at the fields' defaults.
- cms-api: the image runs the nightly backup job, with client tools and script ([backups flow](docs/flows/backups/SPEC.md)).
- web: `/cv` is built from the main `page-cv-a`, the `profile` and `pageCvText` in `views/cv` (queries `PageCv` and `PageCvVisitor`); the new projects section is shown, no main CV answers 404, and `features/cv` is gone (WPQ-9).
- web: `/status` page, and the module status on `/`, come from one `ModuleStatus` part (query `ModuleStatus`, field `moduleStatus`) in place of the `StatusPage` query (WPQ-13).
- root: the smoke stack publishes the header, sign-in, status, CV text, profile and `page-cv-a` content (built from the web mocks by `scripts/smoke/SeedContent.mjs`) before web starts, so the staging web renders real cms-api text.
- cms-api: new content type `page-cv-a` (migration `0013_content.sql`; a collection of CV pages with skills, experiences with roles, projects and educations; no web reader yet) (WPQ-7).
- e2e: every `tests/*.e2e.spec.ts` carries app tags (`@cms-admin`, `@web`, `@cms-api`) and flow tags, checked against `docs/apps` and `docs/flows` by `src/SpecTags.contract.test.ts`; qc selects a test scope with `--grep`.
- scripts: build and push the three app images to a local k3d registry ([local-registry.md](docs/deployments/local-registry.md)).
- scripts: `local-registry-push.sh --no-cache` builds the app images without the Docker layer cache.
- scripts: `pnpm dev:stack:seed` adds one media file and one document with a draft to a running dev stack, so the media and diff screens can be checked at tier 2.
- web: content API layers (server RESTful, server GraphQL with `APP_API_TOKEN`, client RESTful); page text and CV data come from cms-api in three queries with a 180 s per-call cache, and a mock fallback through `MockView.ts` that is on only where `APP_ENV` is not `production` (WEB-1..WEB-9).
- cms-admin: premium SaaS look (indigo primary, rounded cards, sticky sidebar and header, soft focus halo) and toasts for the outcomes of content, media, access and security actions (ADM-1..ADM-10).
- form-commons: theme tokens for the premium look, a `Card` component and a `Toast` provider; web is unchanged.

### Changes

- root: the dependency audit ignores GHSA-fc5q-39xc-vjpf (picomatch, lint-only path, no fixed release) until a fix is published.
- cms-api: the backup job uploads only with `NODE_ENV=production`, the image default; other clusters set their own value ([backups flow](docs/flows/backups/SPEC.md)).
- web, cms-admin: spec: the public site serves `/robots.txt` (production: disallow `/api/`; other stacks: disallow `/`), `/sitemap.xml` (a static list of `/` and `/status` on `WEB_ORIGIN`, no `lastmod`) and `/favicon.ico` (a letter mark of the app name in palette A); robots and sitemap are built per request with a one-hour public cache, and none of the three gets the nonce CSP; the cms-admin host serves a `robots.txt` that disallows `/` ; the web `robots.txt` keeps Next.js's `User-Agent:` field-name case (public-site PS-4, Q-PS8..Q-PS15, criterion 28; user 2026-11-16).
- web: the server fetch layers are simpler (user 2026-11-16): the server RESTful layer is one `request` function plus `get`, `post`, `put`, `patch`, `delete` and `options`, each with `headers`, `body`, `resolveData` and Next.js `next` (`revalidate`, `tags`) options; the server GraphQL layer is one `executeGraphql(query, options)` with a `mock` key, `resolveData`, `next` and a visitor `accessToken`; a failed query is mocked as a whole by its key (`page-cv-a`, `profile`, `cv-common-text`, `site-header`, `sign-in`, `not-found-page`, `module-status`) where `APP_ENV` is not `production`, and no root field is retried alone (WEB-1, WEB-5, Q-WFL1..Q-WFL7).
- cms-api: `page-cv-a.educations` is a repeatable list (`[PageCvA_Education!]`); migration `0015_page_cv_educations.sql` has no DDL (the child table already exists), the snapshot and `schema.graphql` are regenerated (DR1).
- web: the header reads its nav label and CV link from the cms-api `header`, the account menu reads Open CMS, signed-in and sign-out failure text from `moduleAuth` through the sign-in query, and the not-found page reads its text from `header`; `siteText` and `moduleSignIn` are no longer queried (WPQ-12, PS-1, Q-PS4).
- web, cms-api: spec: every web page is a route file that renders one page view (`Page<Name>.tsx` loads the data, `.data.ts` for a load that is not simple, `.graphql.ts` the query, `.client.tsx` the browser part); the CV data moves from `features/cv` into `views/cv`; `/cv` answers 404 when no main CV is published; `/` and a new `/status` page show the module status; the web reads `header`, `module-auth` (was `module-sign-in`), `module-status` (was `module-page-status`), `profile`, `page-cv-text` (was `cv-page-text`) and `page-cv-a`, the `site-text` fields move to `header` and `module-auth`, and `cv-page`, `cv-contact`, `resume` and `site-text` are removed (WEB-11, public-site PS-1, PS-2, PS-3, criteria 16 and 25; user 2026-11-15).
- web: the root layout renders the new server `SiteHeader` (header and sign-in text loaded in parallel) and the not-found page loads its own text; nav, account menu, sign-in dialog, two-factor step and Turnstile widget take their text as props and `features/site-shell` with its text context is removed (PS-1, PS-2, Q-PS1b).
- web, cms-api: spec: each part fetches its own text: the header (`SiteHeader`), the sign-in dialog (`SignIn`) and the not-found page (`NotFoundPage`) run their own queries and pass the text to their client components as props; the shared `SiteShell` query, its text context and the `site-shell` feature go; the error page always uses the built-in last-resort text, so cms-api `siteText` drops `errorTitle`, `errorDescription` and `errorRetry`; a failed sign-in text hides only the sign-in button (public-site PS-1, PS-2, WEB-3, WEB-6; Q-PS1a, Q-PS1b, user 2026-11-15).
- cms-api: migration `0014_content.sql` reshapes the public-site content types: it drops `cv-contact`, `cv-page`, `resume`, `site-text`, `module-sign-in`, `module-page-status` and `cv-page-text` with their rows (no data carried over), creates `module-auth`, `module-status` and `page-cv-text`, adds `navLabel`, `navCvLink`, `notFoundTitle` and `notFoundDescription` to `header`, makes `profile` a single without `photo`, and marks `page-cv-a` `experiences.company` sensitive; reseed the stacks and enter the production content again in cms-admin (WPQ-8).
- cms-api: migration `0012_content.sql` drops the `site_text` columns `error_title`, `error_description` and `error_retry` (the `siteText` fields are gone from the content schema and GraphQL schema; their text is not kept) (WPQ-1).
- cms-api: no longer accepts `NODE_ENV=test`; its tests run with `development` (API-2).
- scripts: `local-registry-push.sh` tags images with a UTC timestamp by default instead of the commit hash (`LOCAL_IMAGE_TAG` still overrides); the build context is unchanged.
- root: spec: the first production deploy makes the site public (Q-OPS4), so the launch gate's live check runs on a local k3s cluster with the production config before it, and a read-only check of the public site follows the deploy; the backup secrets are set in production only, so the real backup download is checked there (Q-OPS6).
- web: the mock fallback is switched by `APP_ENV` (`development`, `staging`, `production`; read at build and at runtime, which must match) instead of `ALLOW_MOCK_FALLBACK`; mocks fill only server GraphQL content reads, on an error, by key; the server, browser and BFF layers raise one error shape `WebApiError` (WEB-9, WEB-10).
- web: spec for `APP_ENV` (`development`, `staging`, `production`, at build and at runtime) as the one switch of the mock fallback, replacing `ALLOW_MOCK_FALLBACK`; mocks only for server GraphQL content reads, only on an error (GraphQL `errors` with HTTP 200 included), chosen by key, loaded by dynamic import and never cached; and one API error shape `WebApiError` for the server and browser layers and the BFF (WEB-5, WEB-9, WEB-10).
- cms-api: `POST /content-types/validate` (owner only) checks a content type definition against the registered types and returns the errors of the submitted definition; it stores nothing (flow schema-builder, SB-10).
- cms-admin: the owner-only schema builder page `/schema-builder` with a field palette, canvas, property panel, live check, JSON import and copy or download; adds the `@dnd-kit` dependency (flow schema-builder, SB-1..SB-14).
- cms-admin, cms-api: spec for the schema builder: an owner-only cms-admin page (`/schema-builder`) that creates or updates a content type schema with a drag-and-drop field palette and canvas (components up to 3 levels), a property panel, live checks through a new owner-only `POST /content-types/validate`, and copy or download of the JSON file; nothing is written on the server, `content:generate` stays a manual step; `@dnd-kit` added to cms-admin only (flow schema-builder, SB-1..SB-14, D24; Q-SB1..Q-SB5 answered by the user 2026-11-12, as recommended).
- web, cms-api: spec: the sign-in text and the status page text are the cms-api single types `module-sign-in` and `module-page-status` (root fields `moduleSignIn`, `modulePageStatus`); web reads them under the aliases `signInText` and `statusPageText`, so its response keys, text types and mocks stay (public-site PS-1, web Q-WCA10; user 2026-11-12).
- cms-api: the content types `sign-in-text` and `status-page-text` are renamed `module-sign-in` and `module-page-status` (GraphQL root fields `moduleSignIn` and `modulePageStatus`). Data migration (D10): `0011_content.sql` drops the old tables without copying their rows; enter the sign-in and status page text again in cms-admin after the deploy. No deploy repo change (flow content-modeling, SCB-11).
- cms-admin: spec for the premium SaaS look: indigo primary with a soft coloured shadow, rose destructive, slate zoning, rounded cards without hard borders, sticky sidebar with an active indicator, sticky header, toasts for action outcomes, a 3 px focus halo with a solid edge, 200/300 ms transitions; tokens stay in form-commons with a `premium` theme block, web keeps its look (ADM-1..ADM-10, D23).
- cms-admin: spec: a dialog closes at once; only its backdrop fades out and takes no clicks while it fades (ADM-9).
- cms-admin: spec: the sidebar shows only the pages the role may read; a role with no read permission sees a Welcome sidebar ("Welcome to the system", "Contact the administrator to be granted access."); no API change, reviewer role out of scope (ADM-11).
- cms-admin: spec: empty states (no rows yet, backups not configured) sit in a card like the loading skeleton; forbidden and load-error notices stay alerts outside cards (ADM-7).
- cms-api: test-stack-only overrides `ACCOUNT_INVITE_RATE_LIMIT_IP`, `ACCOUNT_INVITE_RATE_LIMIT_ACTOR`, `OTP_ISSUE_RATE_LIMIT_ACCOUNT`, `PASSWORD_SUBMIT_RATE_LIMIT_IP` and `PASSWORD_CHANGE_RATE_LIMIT_IP` (same opt-in as the other rate-limit overrides), raised on the smoke and dev stacks so the full e2e suite no longer hits the invite and per-account email-code limits; production defaults are unchanged.
- web: spec for the content API layers (server RESTful, server GraphQL with `APP_API_TOKEN`, client RESTful), page text from cms-api in three queries, per-call cache (180 s default), local mock fallback through `MockView.ts`, a role-display extension point, and `APP_API_URL` replacing `API_INTERNAL_URL` (WEB-1..WEB-8, public-site PS-1..PS-2); the public-site rules now say the homepage shows only the service status view (Q-BFF2); `site-shell` is a base web feature (web RULES "Layers").
- web: spec names the scope of the web API token: `*` `read`, created by a read-only account, on every stack and in production (WEB-2, Q-WCT1).
- root: `docs/deployments/web.md` is the DevOps deployment guide for the web service (image, env keys, routing, release, checks), linked from the DevOps runbook.
- cms-api: every finished request leaves one log line (method, path without query, status, duration in ms), a warning above 1000 ms; the health probes are skipped (API-1).
- root: the dev and smoke stacks keep the test account logins (`STACK_*`) in `.localEnv.agent`, generated once and reused on every start; `stack_load_accounts` replaces `stack_generate_credentials` (ADR 0020).
- cms-api, cms-admin, web: a ticked "Keep me signed in" keeps the sign-in for 30 days (sliding); an unticked one ends with the browser session; existing sessions get 30 days at their next rotation.
- cms-api: `TWO_FACTOR_EMAIL_RATE_LIMIT_IP` overrides the `2fa-email:ip` limit (test stacks only, same opt-in as the other rate-limit overrides); smoke and dev stacks raise it.
- cms-api: `TWO_FACTOR_MANAGE_RATE_LIMIT_IP` overrides the `2fa-manage:ip` limit the same way; the 2FA e2e spec restores its stored account on a kept stack.
- web: `BFF_AUTH_RATE_LIMIT_IP` and the opt-in `ALLOW_BFF_RATE_LIMIT_OVERRIDE=smoke` are set to 10000 on the smoke and dev stacks only; deploy docs list both as never set in production.
- web: the BFF moved from `/bff/v1` to `/api/v1`; `/bff/v1` is removed with no alias or redirect.
- web: imports use `@/` tsconfig path aliases, resolved by Vitest too; base-config: Prettier groups `@/styles/global.css` alone.
- root: `session-gate` breaks checklist sessions only after 40k tokens of growth; the manager resumes from `Next:`; `tokstats` reports per-job tokens.
- root: `session-gate` denies a CHECK or RECHECK naming several tiers; `tokstats` groups Bash output by command after a leading `cd`.
- root: `session-gate` breaks the manager session past 95K tokens of context, under the 100K prompt size Haiku bills at 5x.
- root: `session-gate` names the in-progress feature and its `Next:` line at session start, so the manager skips scanning state.
- root: `session-gate` keeps its state under the project root, so a session that changes folder no longer forks it.
- root: `session-gate` takes the first non-zero context size as the session baseline; a 0 read at the first dispatch counted the whole startup context as growth and broke checklist sessions after about 2k tokens of work.
- root: the manager breaks a session only when `session-gate` denies a dispatch, at a board `Breaks:` point, or after a passed checkpoint or closed feature, never on its own estimate.
- root: qc, security-qc and the builders wait on a long command in bounded steps under 170 s (no open `until` / `pgrep` / `sleep` loop, no turn ended to wait) and report `blocked` after 10 min with no new log line; the manager names the usual length of a tier 2 or 3 checker run.
- root: `test-tiers` keeps only the tiers, when each runs, who does what and missing commands; the checklist format, access preflight and progress file move to `checklist-runs` (planner, qc, security-qc), `.localEnv.agent` and scratch git to `local-env` (builders, qc, security-qc), and the manager's preflight and progress steps to `manager.md`, so the manager and builders preload about 1.1–1.3k fewer tokens.
- root: the planner writes `SPEC`, `PLAN`, `DESIGN` and phase or feature `REPLAN` changes as a draft in `.agent-state/drafts/<name>/` (`.claude/bin/draft start`), revises it in place and reports a summary instead of the drafted text; the manager shows `draft diff --stat` and, on the user's word, runs `draft apply` (refused when a repo file changed since the start; `draft rebase` merges it in 3-way) or `draft drop`.
- root: qc and security-qc run an access preflight before every tier 2 or 3 run: they list the commands, MCP tools, `.localEnv.agent` keys and stack actions the rows need, probe the stack, and stop with `status: preflight` when something is not allowed yet; the manager asks the user once, then sends `GO` (`test-tiers` "Access preflight").
- root: `break-check` blocks a session break while `handoff.md` is behind, snapshots the feature state at each session end, and gates checkpoint pass and feature close.
- root: a phase checkpoint's tier 3 runs only the e2e specs the feature can affect, and the feature checks run no tier 3 and no final run: passed phase rows are carried as `pass` and a tier 3 only feature row is `n/a` with a note, which `break-check --close` accepts (ADR 0022 and its amendment).
- root: one full stack per tier 3 run: only qc starts it for a checklist run (kept mode without e2e; the full suite only when the user asks), a running stack on the same `HEAD` is reused and stays up across a session break (`Stack:` line in `handoff.md`), builders never start it, and a re-test round runs only the failed specs plus the scope of the fix commits.
- root: the manager triages a question about the code, spec or project through `request-validator` instead of answering it or saying it does not know; the validator returns `route: answer` with file:line evidence, and the manager shows it to the user verbatim.
- root: builders, qc and security-qc ask the user (report `blocked`) before adding, changing or deleting anything that affects a database: schema, migrations, seeds, DB config, or data reset and bulk changes, local included (`local-env` "Database changes").
- root: `docs/global/reference/env-vars.md` lists every app's environment variables with purpose, required at start, default and scope.

### Bug fixes

- cms-api: a `float` value (or schema default) outside the Postgres `real` range (above about 3.4e38, or non-zero below about 1.4e-45) is refused with 400 instead of failing at the database with 500.
- web: `/cv` never answers 404 or 500 for its content: with no published main `page-cv-a`, or a failed read with no mock (production), it shows the no-CV-live state (`cv-common-text` `noCvText`, or the last-resort text); an unpublished `cv-common-text` shows the CV without labels; in development and staging a failed read or a single type that answers null gets its mock, a collection that answers empty never does; `/cv` runs three queries (`PageCvA`, `Profile`, `CvCommonText`) (public-site PS-2, Q-PS2c, Q-PS2e, WEB-5).
- cms-api: the content type `page-cv-text` is renamed `cv-common-text` with a new field list including `noCvText` (destructive migration, no data carried over; public-site PS-3, Q-PS7).
- cms-api: accepts `NODE_ENV=staging` (the staging cluster's cms-api crashed at boot on it); the production guards still need `NODE_ENV=production`.
- e2e: the type check passes again (`jsx` and the `@apis/*` path in `tsconfig.json`; explicit presence checks in three specs).

### DevOps patches

- cms-api 0.2.0: backup CronJob runs the cms-api image; time set by Secret `postgres-backup-schedule`; `NODE_ENV=production` in `postgres-backup` ([patch](docs/apps/cms-api/patch-cms-api-0.2.0.md)).
- root: `SMOKE_WEB_PRODUCTION=1 pnpm smoke` builds and runs web with `APP_ENV=production` and its default data cache window (`SMOKE_WEB_APP_ENV`, `SMOKE_WEB_REVALIDATE_SECONDS` in `docker-compose.smoke.yml`); the default stays staging with no cache.
- scripts: the smoke and dev stacks seed the new content types (`header`, `module-auth`, `module-status`, `page-cv-text`, `profile`, `page-cv-a`) from the web mocks; `pnpm dev:stack demo` runs `SeedContent.mjs` instead of `scripts/demo/content/`, and the start check reads `pageCvAList` and `experiences.company`. No deploy-repo change (WPQ-10).
- web 0.2.0: `API_INTERNAL_URL` is renamed `APP_API_URL`, `APP_API_TOKEN` is added to `web-secrets`, `WEB_REVALIDATE_SECONDS` is dropped, `APP_ENV` is added to `web-secrets` and as the GitHub variable `APP_ENV` for the image build, which must be `production` (the `production` Environment refuses any other value; the two must match); create the token as a `guest`-role account (not owner or admin) and run the post-deploy `_maskedFields` check; release web only after the cms-api release that serves the page text types ([patch-web-0.2.0.md](docs/apps/web/patch-web-0.2.0.md)).
- web 0.2.0, local k3s cluster: remove the cms-api route on the web host (Ingress `cms-api-staging`, IngressRoute `cms-api-staging-upload`) so the web BFF answers `/api/v1/*`, and rebuild the web image from a clean commit; the old image logs the server env, so rotate those values if reused ([patch-web-0.2.0.md](docs/apps/web/patch-web-0.2.0.md)).

## 0.1.0 (2026-11-05)

Repo 0.1.0, cms-api, cms-admin and web 0.1.0, e2e 0.0.2: the web BFF, the content schema moves to component paths, admin labels and widths, and the fixes since 0.0.1.

### Versions

| Part               | Version | Changed in this release |
| ------------------ | ------- | ----------------------- |
| repo               | 0.1.0   | yes                     |
| `@abyss/cms-api`   | 0.1.0   | yes                     |
| `@abyss/cms-admin` | 0.1.0   | yes                     |
| `@abyss/web`       | 0.1.0   | yes                     |
| e2e                | 0.0.2   | yes                     |

### New features

- web: BFF sign-in with Turnstile and sealed session cookies; CV page on `/cv` ([ADR 0018](docs/adr/0018-web-bff.md)).
- cms-api: content fields take `displayName` and `width`; component field names may be SQL reserved words.
- cms-admin: document form shows title-case labels, text inputs and field widths.

### Changes

- web: the root layout renders the new server `SiteHeader` (header and sign-in text loaded in parallel) and the not-found page loads its own text; nav, account menu, sign-in dialog, two-factor step and Turnstile widget take their text as props and `features/site-shell` with its text context is removed (PS-1, PS-2, Q-PS1b).
- cms-api: content fields take `component`, `displayName` and `width`; five schemas move to the new format ([content-schema](docs/modules/content-schema.md)).
- cms-api: migration `0006_content.sql` renames two component tables and drops old cv-page columns and tables.
- cms-api: `identifier.reserved` still applies to every field except a component field's name.
- cms-api: cv-page field `referees` is renamed `references`; migration `0007_content.sql` holds comments only.
- cms-api: cv-page `experiences.company` and `references.phone` are sensitive; migration `0008_content.sql` holds comments only.
- cms-admin: field labels, widths and inputs follow the new content definitions (CPS-6, pending).
- web: the browser no longer calls cms-api; a BFF in web holds sessions and checks Turnstile ([ADR 0018](docs/adr/0018-web-bff.md)).
- web: the reviewer button and the `/status` page are removed; `NEXT_PUBLIC_API_BASE_URL` is gone.
- cms-api, cms-admin: cms-api is served on `admin.<domain>` only; the dev server proxies `/api`.
- root: smoke and dev stacks serve cms-api on the admin host only; CI no longer reads `NEXT_PUBLIC_API_BASE_URL`.
- root: agent hooks `session-gate` and `read-guard` gate agent sessions and large reads ([global FLOW](docs/global/FLOW.md)).
- root: the planner sizes each feature small, medium or large; medium and large break after the plan.
- root: specs keep no change log; each fact is written once and referred to by id.
- cms-admin: screen text is read through locales; copy files move to `configs/locales/en`.

### Bug fixes

- cms-api: `cv-page` `references.phone` and `experiences.company` are masked for `public` and `reviewer`.
- cms-admin: a failed screen text load shows a retry state; the conditional-use warning is gone.
- web: unmatched BFF paths get a static CSP; unlisted methods answer `405` with `Allow`.
- root scripts: smoke and dev stacks route the admin `/api` path and set the web origin and secret.
- e2e: specs follow cv-page names and routes; stale reviewer specs removed.

### DevOps patches

- web-bff-hardening: web secrets and env, and the API route moved to the admin host ([web](docs/apps/web/patch-web-0.1.0.md), [cms-api](docs/apps/cms-api/patch-cms-api-0.1.0.md), [cms-admin](docs/apps/cms-admin/patch-cms-admin-0.1.0.md)).
- web-bff-hardening rollout: web first, then the route move and cms-admin.

## 0.0.2 (2026-11-04)

Repo 0.0.2 and cms-api 0.0.2: tag-driven release CI and the cms-api integration tests on release tags.

### Versions

| Part               | Version | Changed in this release |
| ------------------ | ------- | ----------------------- |
| repo               | 0.0.2   | yes                     |
| `@abyss/cms-api`   | 0.0.2   | yes                     |
| `@abyss/cms-admin` | 0.0.1   | no                      |
| `@abyss/web`       | 0.0.1   | no                      |

### DevOps patches

- Tag-driven release ([ADR 0016](docs/adr/0016-tag-driven-release-ci.md)): `v<x.y.z>` tags build `<x.y.z>` images; CI stops bumping the deploy repo ([cms-api](docs/apps/cms-api/patch-cms-api-0.0.2.md), [cms-admin](docs/apps/cms-admin/patch-cms-admin-0.0.2.md), [web](docs/apps/web/patch-web-0.0.2.md)).
- cms-api integration tests (Testcontainers) run in their own job, only on `v<x.y.z>` tags, gating the cms-api publish.
- Test coverage for the tag refusal when `release-apps.sh` fails.

## 0.0.1 (2026-11-04)

First versioned release: everything built up to this date.

### Versions

| Part               | Version | Changed in this release |
| ------------------ | ------- | ----------------------- |
| repo               | 0.0.1   | yes (first version)     |
| `@abyss/cms-api`   | 0.0.1   | yes                     |
| `@abyss/cms-admin` | 0.0.1   | yes                     |
| `@abyss/web`       | 0.0.1   | yes                     |

### New features

cms-api:

- Content engine: JSON-schema content types (root plus up to 3 component levels), reviewed SQL migrations, the type registry ([content-modeling](docs/flows/content-modeling/SPEC.md)).
- Documents REST API: list, read, create, versioned draft save with masked `409` diff, publish, unpublish, bulk actions, presence ([content-editing](docs/flows/content-editing/SPEC.md)).
- Read-only GraphQL API over published document reads, with the same authorization and masking as REST ([public-site](docs/flows/public-site/SPEC.md)).
- Access control: ranked system and custom roles, field permissions with `***` masking and conditions, scoped API tokens ([access-admin](docs/flows/access-admin/SPEC.md)).
- Identity: rotating refresh tokens with reuse detection, TOTP or email 2FA, invitations, password reset, owner setup ([sign-in](docs/flows/sign-in/SPEC.md), [password](docs/flows/password/SPEC.md), [two-factor-setup](docs/flows/two-factor-setup/SPEC.md), [owner-setup](docs/flows/owner-setup/SPEC.md)).
- Media library: magic-byte-checked uploads, image re-encoding, replace, alt text, delete when unreferenced, purge job, files stored as `<stem>_<hash8>.<ext>` ([media](docs/flows/media/SPEC.md)).
- Reviewer sessions: self-service 24 h read-only access behind Turnstile, owner switch, session log, `REVIEWER_FEATURE_ENABLED` switch ([reviewer](docs/flows/reviewer/SPEC.md)).
- Owner-only backup download: list the nightly encrypted dumps and get a 60 s link after password plus 2FA ([backups](docs/flows/backups/SPEC.md)).
- Always-on security audit log ([security-audit](docs/flows/security-audit/SPEC.md)); health probes; production config guards; separate database roles with TLS `verify-full`.

cms-admin:

- Sign-in with the two-factor step, owner setup, invitation (set password), forgotten password, profile, password change, two-factor settings.
- Accounts, roles and the permission matrix, API tokens.
- Content: collection lists with bulk actions, the document editor with draft, publish, version-conflict merge and presence.
- File Library: search, filter, upload with honest progress, replace, alt text, delete.
- Reviewer switch and session log, Backups page, home status card.

web:

- Public CV page from published content over GraphQL, with sensitive fields masked and richtext sanitized.
- Sign-in dialog with the two-factor step, reviewer access dialog, `/status` page; CSP with a per-request nonce.

Repository:

- CI on GitHub Actions: checks per affected app, images on GHCR, the image tag bump in the deploy repo.
- Pre-commit formatting with husky and lint-staged.
- Licensed under AGPL-3.0-only ([LICENSE](LICENSE), [NOTICE](NOTICE)).
- Docs organized as global, app and flow specs, module docs, DevOps docs and local guides ([SPEC.md](SPEC.md)).

### Bug fixes

- cms-api: rejected uploads no longer answer 502 or lose their 403; `requestTimeout` is 5 min.
- cms-admin, form-commons: uploads outlast the 10 s client timeout; progress, long file names and the `MediaInput` frame are fixed.
- cms-api, cms-admin, e2e: refresh races across browser tabs signed users out.
- cms-api: expired tokens can't be updated; conditional create counts as ungranted; purge keeps other providers' media; reads include media `sha256`.
- cms-admin: jitless Zod keeps CSP; backup status loads on demand; dialog focus returns; tables fit 375 px; emoji initials intact.
- web: masked CV fields show "Hidden" for reviewers.

### DevOps patches

Apply these to the deploy repo for this release (staging first, then production):

- [docs/apps/cms-api/patch-cms-api-0.0.1.md](docs/apps/cms-api/patch-cms-api-0.0.1.md): port key, `/api` on the bare domain, the reviewer switch key, removed keys, rollout order.
- [docs/apps/web/patch-web-0.0.1.md](docs/apps/web/patch-web-0.0.1.md): port key, image and overlay names, TCP probes, template keys.
- [docs/flows/media/patch-media-0.0.1.md](docs/flows/media/patch-media-0.0.1.md): Traefik read timeout, the `api-upload` route and its two middlewares.

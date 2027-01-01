# @abyss/cms-admin

Admin console. React 19 + Vite, served by nginx at `admin.<domain>`; `VITE_API_BASE_URL` points it at the API, which production serves on the same host under `/api` (`https://admin.<domain>/api/v1`, [traefik.md](../../docs/deployments/traefik.md)).

Features (`src/features/`):

- `auth`: sign-in, 2FA step, password reset and invitation pages, owner setup, session handling.
- `security`: the signed-in account's 2FA and password settings.
- `content-types`: reads the content-type definitions that the other features build on (no pages of its own).
- `access`: accounts, roles with the permission matrix, and API tokens.
- `media`: media library and the media picker for document fields.
- `content`: dynamic document form, collection list with bulk actions, conflict merge, presence.
- `reviewer`: reviewer switch, sessions log and the read-only reviewer mode.
- `backups`: list of the nightly database backups and, for the owner only, a download behind password + 2FA code (ADR 0013). A caller with only `backups: read` (a reviewer) sees kind, date and size. The nav item always shows for the owner; the page reads the list when it opens and again on "Refresh" (the server throttles it per actor), and shows the not-configured state when the storage keys are unset.
- `views/schema-builder`: owner-only schema builder page (`/schema-builder`): a drag-and-drop field canvas, field properties popup and live check through `POST /content-types/validate`. It exports the schema JSON, and where cms-api has `SCHEMA_SAVE_ENABLED` on (never in production) it also saves or deletes content types (flow schema-builder).
- `audit-logs`: owner-only audit log, sign-in summary and purge (`/audit-logs`).
- Account pages: profile with avatar (`/settings/profile`), change password (`/settings/password`) and two-factor settings (`/settings/security`).
- `status`: the home page `/` (`views/status`): quick-action links, sign-in security (owner), document status counts and activity charts (`activity_stats: read`), and the API status card that calls `GET /health` (cms-api's public health path) on the cms-api origin.

## Auth (D14)

- **Session state**: Redux Toolkit `authSlice` (`src/features/auth/session/store/Auth.slice.ts`):
  `status` (`unknown` until the start-up refresh settles, then
  `authenticated` / `anonymous`), the access token and the `/me` user. The
  access token lives **in memory only**: never in localStorage,
  sessionStorage or JS cookies. The Redux DevTools hook is off in production
  builds. The refresh token is the API's HttpOnly `__Secure-abyss_rt` cookie,
  which JS never sees.
- **Feature facades**: every feature that another feature or `app/` uses has an
  `index.ts` with named exports only. Features import each other only through
  that `index.ts`, never a deep path, and only downward in the SPEC §2 order
  auth < security < content-types < access < media < content, reviewer, backups
  (`content-types` and `status` import no feature). ESLint
  (`eslint.config.mjs`, `FEATURE_TIERS`) enforces both; test files may go deep
  for `vi.mock`. `test/architecture/FeatureTiers.architecture.test.ts` pins each facade's export list and
  checks every cross-feature import targets an `index.ts`.
- **Auth facade**: besides `useCurrentUser`, `useSession` and the `Session`
  type, it shares `useEmailCode` and the password form pieces
  (`newPasswordShape`, `passwordsMatch`, `PASSWORDS_MATCH_ISSUE`) with
  `security`. `src/features/auth/AuthWiring.setup.ts` (`createSession`,
  `createAuthApi`, `authReducer`, `accessTokenOf`, interceptor and cross-tab
  helpers) is for `src/app/**` only; ESLint blocks `app/**` imports from
  features and lib, and features imports from lib.
- **Session lifecycle**: `src/features/auth/session/Session.ts` (`restore`, `signIn`,
  `signOut`, `expire`), wired in `src/app/AppServices.setup.ts`. Every refresh goes
  through one single-flight call. The cookie rotates on use, so two parallel
  refreshes would look like token reuse and revoke the session.
- **Across tabs**: `src/features/auth/session/refresh/CrossTabRefresh.ts`. Tabs take turns
  under the Web Lock `abyss-admin:refresh`; the tab that refreshes posts the
  new access token on the BroadcastChannel `abyss-admin:session`, and a tab
  that waited uses it instead of sending its own refresh. If the message is
  late, the waiting tab refreshes with the already rotated cookie (a normal
  rotation). Without Web Locks each tab refreshes alone and cms-api's 10 s
  grace window for a just-rotated token keeps the session alive. The token
  only travels between same-origin tabs in memory, never into storage.
- **Start-up**: `main.tsx` calls `session.restore()` once, outside React. Until
  it settles, protected routes show "Restoring your session" instead of the
  login page.
- **Interceptor**: `src/features/auth/session/refresh/Auth.interceptor.ts` adds `Authorization: Bearer`.
  On a 401 from a protected call it refreshes once, and concurrent 401s wait
  for that same refresh. It then retries each call once. If the refresh fails,
  or a retried call gets 401 again, the session ends and the router shows
  `/login`. Requests flagged `shouldSkipAuthRefresh` (login, refresh, logout) are
  never retried.
- **Login errors** are generic (`Login.errors.ts`): incorrect credentials (any
  4xx but 429 and the human check), human check failed or unavailable, rate limited (429; uses `Retry-After` when cms-api exposes it via CORS,
  otherwise a generic wait message), network, unexpected.
- **2FA**: a `requires2FA` login answer opens `TwoFactorModal` (kit
  `Dialog` via `src/components/Modal.tsx`: focus trap, Esc closes, an outside
  click does not). The temp
  token stays in component state only. TOTP accounts type the app code;
  email accounts get the code sent once on open (`useEmailCode.ts`, resend
  blocked for the 429 `Retry-After`) and a warning that TOTP is safer. A dead
  temp token (5 wrong codes or 300 s) closes the dialog with a notice.
- **Security settings** (`src/features/security`, `/settings/security`,
  linked as "Security settings" in the top bar's user menu): 2FA status, TOTP setup (QR drawn
  client-side with `qrcode.react` from the `otpauth://` URI, plus the
  grouped manual key), email codes, turn off, all confirmed with code +
  current password in dialogs. Change password is its own page
  (`/settings/password`, `views/change-password`, on the same feature) and ends
  every session: `session.expire('password-changed')` and the sign-in page shows
  why (`auth.endNotice`). Re-auth failures come back as 403, so the interceptor
  never treats them as an expired session.
- **Access** (`src/features/access`): `/accounts` (paged list, invite
  dialog, disable with a named confirmation, Enable and Resend invite without
  confirmation, shown only on manageable rows and with `accounts:update` /
  `accounts:create`), `/roles` and `/roles/:roleId`
  (permission matrix: subjects x actions; content rows open readable /
  writable field pickers fed by `GET /content-types`, sensitive fields
  flagged, and a collapsed "Advanced: row conditions" JSON textarea that the
  server validates). Saving sends the whole permission set (`PUT
/roles/:id/permissions`); 400 issues and `PERMISSION_NOT_HELD` indexes are
  mapped back to matrix rows. Actions are hidden according to the caller's own
  role rows (`rolePermissions` of `GET /auth/me`, `useCallerAccess.ts`; owner = all; Users / Roles and permissions nav
  links hidden when not readable). This is only a hint: cms-api enforces
  every rule and its answers (403, 404, 409) are handled in the UI. Dialogs
  use the form-commons Radix `Dialog`; `components/Modal.tsx` wraps it and, by
  default, ignores outside clicks and focus. A lint rule forbids `<dialog`.
- **API tokens** (`/api-tokens`, `ApiTokensPage.tsx`): paged list
  (name + token prefix, access summary, derived status, expiry, last used;
  "Created by" appears when the list holds other accounts' tokens). Create
  and Edit share `TokenFormDialog` (name, optional expiry date = end of that
  day in the user's time zone, a content-only permission grid with field
  pickers). Creating switches the same dialog to `TokenReveal`: the raw token
  is shown once, with Copy, and can only be closed with "I have copied it"
  (no Esc or outside click). It lives only in that component's state
  (the create mutation has `gcTime: 0`) and is never in the list or any
  cache. Edit sends only the changed fields (`name`, `scope`, `expiresAt`);
  no change, no request. Revoke asks for a named confirmation. Create needs
  `api_tokens:create`; Edit and Revoke need `api_tokens:update` and are
  hidden on revoked tokens, and Edit is also hidden on expired ones (a 409
  `API_TOKEN_EXPIRED` on save closes the dialog with a notice and refreshes
  the list); the nav link needs `api_tokens:read`. Grid cells
  the caller's role does not hold are disabled (hint only); a 403
  `API_TOKEN_SCOPE_NOT_HELD` marks the refused cells by `details.indexes`.
- **Dynamic document form** (`src/features/content`):
  `/content/:slug/new` and `/content/:slug/:documentId` (`DocumentEditPage`). The form is built from
  `GET /content-types/:slug` (`FieldTree.rules.ts` rebuilds the tree from the flat
  path list) and the draft from `GET /documents/collection/:slug/:id?status=draft`.
  A single type's page is `/content/:slug`, reading and writing
  `/documents/single/:slug`.
  `DynamicFormRenderer` maps each field type to a form-commons input through
  `Field.registry.tsx` (string, text, integer, decimal, boolean, date,
  datetime, biginteger, float, double, time, enumeration, json, richtext,
  media, metadata). `ComponentList` handles component fields (a dashed
  add box, a corner remove button, up/down buttons; a non-repeatable component holds one item) and nests to the API's
  depth limit; each item keeps its `componentUid` in form state
  (`ITEM_UID_KEY`). Masked fields (`_maskedFields`) show "Protected (***)",
  read-only, and are never sent. Richtext uses the Tiptap `RichtextInput` (sent as HTML,
  blank = null). Media fields (`features/media/field/MediaField.tsx`) hold the embedded file
  the API returns and send only its uuid (null detaches); the field offers
  the library picker (`MediaPickerDialog`, needs `media:read`) and upload
  (needs `media:create`).
  Uploads go through `UploadDialog` (`features/media/`): a confirmation list with
  previews and flagged files, then at most 2 files at once with per-file and total
  progress, retry of one failed file, and a confirm before closing mid-upload.
  Media library: `/media` (`features/media/`) lists files with upload,
  alt text edit (PATCH, blank clears) and delete behind a confirm; a file
  still attached to a document keeps the dialog open with the `MEDIA_IN_USE`
  reason. Shown in the nav for roles with `media:read`; buttons follow the
  `media` create/update/delete permissions.
  Create sends every filled field; save on an existing draft sends only the
  top-level fields and component lists that changed, plus `version`
  (`Document.form.ts`). A 409 opens the conflict merge modal (below);
  a 400 `DOCUMENT_INVALID` shows the server's message. `required` is not in
  the content-types API, so required marks and errors come from the server.
- **Conflict merge** (`ConflictMergeModal`, `Merge.reducer.ts`,
  `MergeTree.rules.ts`, `MergeDescribe.rules.ts`): a 409 `DOCUMENT_VERSION_CONFLICT` on
  a draft save opens a modal listing the server's `diff` as `DiffViewerBlock` cards (local to
  `views/document-edit/merge`; saved vs your version; default = keep yours; "Keep
  all of mine" / "Take all saved"). Entries of masked fields (the 409's and
  the form's `_maskedFields`) are dropped before display and never sent. Save
  PUTs only the client choices (changed values; a touched component list is
  sent whole, items named by `componentUid`, partial values) with the 409's
  `currentVersion`; all-saved just reloads. A second 409 re-diffs inside the
  modal. If the role cannot read the row, or only masked fields differ, the
  page keeps the reload alert only.
- **Presence** (`PresenceBanner`): on an existing document, a React Query
  heartbeat `POST /documents/collection/:slug/:id/presence` (single types:
  `/documents/single/:slug/presence`) every 60 s
  (`PRESENCE_HEARTBEAT_MS`) while the page is open; it stops on unmount. The
  response includes the caller, who is filtered out by account id. Other
  editors show as an info banner. A failed heartbeat (403, 404, network) shows
  no error: nothing appears if none has succeeded, else the last list stays.
- **Collection list and bulk** (`CollectionListPage`, `BulkCreateDialog`,
  `BulkDeleteDialog`, `bulk/`): `/content/:slug` lists a collection (drafts
  for draft-and-publish types, `GET /documents/collection/:slug?status=draft`, 10 per
  page by default, changeable in the pagination) in a form-commons `SortableSheet`:
  the id, up to three root scalar columns of the type, the publish status where
  the type has draft and publish, and Updated; server-side sort, filters
  (`ListFilters`), a row actions menu.
  Rows are selectable when the role holds `publish`, `unpublish` or `delete`
  on the type (or `*`); the bar offers Publish / Unpublish / Delete (delete
  asks first and names the count). Actions run non-atomic (`POST
/documents/collection/:slug/bulk/<action>`, publish sends each row's `version` as
  `expectedVersion`); the page shows "Published 4 of 5" with a reason per failed
  document and keeps those rows selected. Selection covers the current page only
  and resets on page, page size, sort or filter change. "Import
  documents" (needs `create`) takes a JSON array of up to 50 document trees
  (`{ values, components }`), checked client-side (valid JSON, array, 1-50
  objects) and then per item by the server. Default is non-atomic: created
  items are removed from the text so a retry cannot duplicate them, and each
  failed item is listed by position; "All or nothing" sends `atomic: true` and
  shows the one failing item. A single type has no list: `/content/:slug` is its
  one document page (an empty form while none exists), and its `/new` and
  `/:documentId` addresses redirect there.
- **Owner setup** (`/setup`): public page, reachable only while
  `GET /setup/status` says `open` (else it redirects to `/login`; a failed status
  call shows a retry). Fields: setup
  token (`OWNER_SETUP_TOKEN` of cms-api, password type, kept in form state only,
  never in the URL, storage or store), email, optional display name, password and
  a client-side repeat, plus the human check. 401 marks the token field, 400 the named fields, 409 the
  email, 404 returns to `/login` ("Setup is already complete"), 429 shows the wait
  time. Success clears the form and goes to `/login` with a notice and the email
  prefilled. The login page shows a "no owner yet" notice with a link to `/setup`
  while the status is open (nothing when closed or when the call fails).
- **Routes** (`src/config/App.routes.ts`): `/login`, `/setup`, `/reset-password`,
  `/set-password`, and `/`, `/settings/profile`, `/settings/password`,
  `/settings/security`, `/media`, `/reviewer`, `/backups`, `/audit-logs`, `/schema-builder`, `/accounts`, `/roles`,
  `/roles/:roleId`, `/api-tokens`, `/content/:slug`, `/content/:slug/new`,
  `/content/:slug/:documentId` behind `ProtectedRoute` + `AppShell` (side menu from `md` up, top bar on every
  width with the user menu (initials avatar: Profile, Change password, Security settings, Sign out; reviewers
  see only "End review") and, below `md`, the Menu button with its sheet; sections from
  `config/NavSections.constants.ts`, empty sections hidden;
  `components/layouts/`).
- **Folders** (`code-standards` §4.6): `app/` wires store, providers and routes;
  `views/<page>/` holds one page and every part only it uses; `features/<name>/`
  holds a feature's API, queries, state, hooks and parts shared by several pages;
  `components/` shared UI (`layouts/` for the shells); `lib/` the HTTP
  client, API service wiring, library setup and helpers; `config/` the constants and locale text.
  Imports go down only: app → views → features → components / lib / config,
  except `components/layouts/`, which reads session and caller state from
  features and mounts the reviewer banner.
  A view folder imports no other view (ESLint).
- **View registry** (`src/views/Views.registry.ts`): every page with its `path`,
  optional `navItems` (label, path, permission subject and action) and optional
  `useNavItems`, which returns `{ items, isLoading, hasFailed, retry }` so the
  menu can show skeleton rows or a retry line (the content list view uses
  `useContentNavItems`: one link per content type the caller may read, under
  `singleTypes` or `collectionTypes` by kind; `/content/:slug` of a single type
  shows its one document, or the create form when none exists).
  `app/AppRoutes.setup.tsx` builds the routes from it and hands `APP_NAV` to
  `AppShell`. Within a menu section the fixed `navItems` come first, then the
  `useNavItems` ones, each in registry order. Routes are protected unless listed in
  `PUBLIC_ROUTE_PATHS` (same file, the four auth pages). A new page is one
  `views/<page>/` folder plus one entry in the registry.
- **Feature registry** (`src/features/Features.registry.ts`): each feature folder
  has its `<x>Feature` entry in its `<Name>Api.context.tsx` (`auth`: `Auth.feature.ts`), with its optional `apiServices`
  (`defineApiService(createXApi, XApiProvider)`, `lib/ApiService.setup.tsx`).
  `app/AppServices.setup.ts` builds each feature API from the registry and
  `AppProviders` nests the providers inside the session provider.

End-to-end coverage lives in [`apps/e2e`](../e2e/README.md).

## Reviewer access

- `/reviewer` (nav "Reviewers", owner only by default): the on/off switch
  (`PUT /reviewer/settings`; switching off asks first because it ends every live
  reviewer session) and the log of sessions (`GET /reviewer/sessions`: visitor
  role, note, browser, start, active/ended, seat held or released, with the
  seats in use of the maximum; rows of the old entry form also show purposes
  and notes). The switch is disabled without the `reviewer_settings` update
  permission. The note is sanitised HTML shown through `RichtextView`;
  every other visitor string is text; the IP is never shown.
- While the server's `REVIEWER_FEATURE_ENABLED` switch is off, cms-api answers
  `404 REVIEWER_FEATURE_OFF` to the status and sessions calls. The page then
  shows one notice ("Reviewer access is turned off on this server") and hides
  the switch and the log; the menu item stays for the owner. A 4xx is not retried.
- Entry: while `GET /reviewer/status` says open, the login page offers the
  reviewer entry dialog (`views/login/ReviewerEntryDialog.tsx`: visitor role,
  optional note, Turnstile). cms-api sets the reviewer pass cookie.
- Reviewer mode: a reviewer session (not an account) sees a read-only banner
  with "End review", no write controls and none of the pages in
  `REVIEWER_BLOCKED_PATHS` (`App.routes.ts`). This is a hint only; cms-api
  refuses every write.

## Run

```bash
cp .env.example .env.local     # then adjust
pnpm --filter @abyss/cms-admin dev       # http://localhost:5173 (DEV_SERVER_PORT)
```

`@abyss/form-commons` and `@abyss/ab-slider` are consumed from their `dist/`, so
build them once first (`pnpm build` at the root does this through Turborepo's
`^build`).

## Config

- `src/config/App.env.ts` is the only module that reads `import.meta.env`. Every
  key is documented in [`.env.example`](.env.example). `VITE_*` values are
  baked in at build time, so they are public: never put secrets there.
- `src/config/Api.endpoints.ts` is the single map of API paths.
- `src/config/locales/` holds the user-facing text. `en/` has one file per
  screen (`Login.ts`, `Content.ts`, ...) plus `Common.ts` (shared text, always
  loaded). Product code reads it only through `@config/locales`
  (`loadScreenText`, `useScreenText`, `COMMON_TEXT`); tests may also import
  `@config/locales/en` (`EN_TEXT`). ESLint rejects any other import of a
  locale folder or file.
- `src/config/` keeps only cross-feature constants (`Http.constants`,
  `Auth.constants`, `App.routes`). A feature's own constants live in
  `src/features/<name>/<Name>.constants.ts`; other code reads them through
  that feature's `index.ts` (ESLint forbids importing another feature's
  constants file).
- `src/lib/Api.client.ts` is the Axios instance. It strips trailing slashes
  from every request path (`src/config/StripTrailingSlashes.rules.ts`, SPEC §6), so no proxy can answer with a redirect.

Styling: Tailwind v4 with the form-commons theme. `src/main.tsx` imports only `src/styles/global.css`, which pulls in the theme, the slider styles, `fonts.css`, `base.css` (element styles) and `app.css` (app styles).
Components use semantic tokens only (`bg-card`, `text-muted-foreground`).

## Docker

```bash
docker build -f apps/cms-admin/Dockerfile --build-arg VITE_API_BASE_URL=... \
  --build-arg VITE_TURNSTILE_SITE_KEY=... -t abyss-cms-admin .
```

Multi-stage: `turbo prune`, build (form-commons first), then the static files
on `nginx-unprivileged` (non-root, port 8080). `nginx.conf` sets
`absolute_redirect off; port_in_redirect off;` so nginx never redirects to its
internal host or port behind Traefik, and falls back to `index.html` for client
routes. The build fails without `VITE_API_BASE_URL` or `VITE_TURNSTILE_SITE_KEY` (the Turnstile site key, public by design, baked into the bundle).

Health routes (SPEC ADM-12, reached in the cluster only): nginx answers `GET /health` and `GET /health/live` itself with 200 `{"status":"ok"}`, and `GET /health/ready` with 200 only when cms-api's `/health/live` (at the runtime env `APP_API_ORIGIN`) answers 200 within 2 s, else 503 `{"status":"error"}`. Any other `/health/...` path is a JSON 404, never the app shell; all answers send `Cache-Control: no-store` and the D17 headers. `APP_API_ORIGIN` (`http(s)://host[:port]`, no path) is required: `nginx/16-health-routes.sh` stops the container without it. It is not `VITE_API_BASE_URL` and is not read by Vite.

`public/robots.txt` disallows every crawler on the admin host (public-site PS-4); Vite copies it to the root of `dist/` and nginx serves it before the SPA fallback.

The app icon set (D27) is `public/favicon.ico`, `public/icon.png` and `public/apple-touch-icon.png`, byte-identical copies of the `apps/web/public/` files (steps to make a new icon: `apps/web/README.md`). `index.html` links all three; `APP_ICON_PATHS` in `src/config/App.routes.ts` names the same paths, and `App.routes.test.ts` checks the two agree. The app name link of the side menu and top bar shows `icon.png`.

## Scripts

| Script      | What it does                                                                          |
| ----------- | ------------------------------------------------------------------------------------- |
| `dev`       | Vite dev server                                                                       |
| `build`     | Production bundle in `dist/`                                                          |
| `preview`   | Serve the built bundle locally                                                        |
| `test`      | Vitest + Testing Library (jsdom)                                                      |
| `lint`      | Oxlint (base-config + react, jsx-a11y, vitest) then ESLint (base-config, react-hooks) |
| `typecheck` | `tsc --noEmit`                                                                        |

The `abyss/file-names` ESLint rule (ADR 0008, run by `pnpm lint`) fails on a file or folder under `src/` and `test/` that breaks the naming rule.

## Security headers (SPEC D17)

nginx sends the CSP, HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (`camera=(), microphone=(), geolocation=(), payment=()`) and `X-Frame-Options: DENY` on every response
(every location includes `/etc/nginx/conf.d/security-headers.inc`, rendered at
container start by `nginx/15-security-headers.sh` from
`nginx/security-headers.inc.template`). The CSP is
`script-src 'self' https://challenges.cloudflare.com`, `frame-src https://challenges.cloudflare.com` (Turnstile, D25), `style-src 'self' 'nonce-<$request_id>'` + `style-src-attr 'unsafe-inline'`,
`img-src 'self' data: blob: https:` + Cloudinary (`https:` shows external richtext images, D38), `frame-ancestors 'none'`.
`connect-src` is `'self'` plus the API **origin** (a CSP host-source with a path
matches that exact URL only): the origin of the `VITE_API_BASE_URL` the image
was built with, or the runtime env `CSP_CONNECT_SRC` (space-separated origins)
when set.

`CSP_EXTRA_IMG_SRC` (runtime env, optional) appends space-separated
`http(s)://host[:port]` origins to `img-src` only. It exists for test stacks
whose media provider serves files from another origin (the smoke stack sets the
web origin); production leaves it unset and the header is unchanged. Any other
value (path, `;`, quote, `*`, keyword) makes the container exit non-zero.

`CSP_MEDIA_IMG_SRC` (runtime env, optional) adds the S3 media origin to
`img-src`, right after `https://res.cloudinary.com`. It takes exactly one
`https://host[:port]` origin (the `MEDIA_S3_PUBLIC_URL` origin); unset, the
header is unchanged. Anything else (`http:`, path, `;`, quote, `*`, keyword, two
origins) makes the container exit non-zero, naming the key.

The nonce exists because Radix dialogs inject a scroll-lock `<style>` whose
content depends on the measured scrollbar width, so a fixed sha256 hash would
differ per OS/browser. nginx uses `$request_id` (128 random bits) as the nonce
and adds `<meta name="csp-nonce">` to the HTML shell (`sub_filter`);
`src/main.tsx` hands it to react-remove-scroll-bar through `get-nonce`.

The CSP has no `'unsafe-eval'`, so the bundle must not use `eval` or
`new Function`. Zod runs with `jitless` for that reason: its eval probe would
log a CSP violation on every page (`src/lib/Zod.setup.ts`, imported first in
`src/main.tsx`).

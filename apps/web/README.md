# @abyss/web

Public site. Next.js 16 (App Router) with React 19, run by Node in its own
container behind Traefik at `<domain>`; the API lives on the same origin under
`/api`. Decisions: [ADR 0004](../../docs/adr/0004-web-nextjs-app-router.md).

Routes:

- `/cv` is the CV page. `app/cv/page.tsx` renders only `views/cv/PageCv`
  (Server Component), which loads the `PageCv` GraphQL document through
  `PageCv.data.ts` (`loadPageCv`, public role: the main `page-cv-a`, the
  `profile` and `cvCommonText`) and hands it to the client `PageCvClient`. No
  main CV answers 404. Anonymous visitors see the server data; a signed-in
  account refetches the `PageCvVisitor` selections through `GET /api/v1/cv/{documentId}`
  (BFF, keyed by actor), and sign-out returns to the server data. `PageCvClient`
  renders `ContactCard` (the profile) and the sections `CvSection` (summary,
  skills), `ExperiencesSection`, `ProjectsSection` and `EducationsSection`; an
  empty section is not drawn. A field named in `_maskedFields` shows
  `MaskedPlaceholder` ("Sign in to view"), never the value. Richtext is
  sanitized on the server (`sanitizeCvRichtext` in `PageCv.data.ts`), so the
  components only see clean HTML.
- `/cv/b/<documentId>` is the CV-B page of the signed-in owner (public-site PS-9, PS-10). `app/cv/b/[documentId]/page.tsx`
  renders `views/cv-b/PageCvB`: not-found for a malformed id or a session that is not the owner's,
  else the client shell `PageCvBClient`, which reads `GET /api/v1/cv/b/{documentId}` (BFF,
  `answerCvBRead`, owner only) and shows the CV-B; `/cv/b` alone is not-found. It carries the
  same no-index and private cache headers as `/cv`.
- `app/error.tsx` is the error state for any page (client component, "Try
  again" calls Next's `retry`). It never reads the thrown error, so no server
  message and no other visitor's data is shown. A failure while the page
  streams cannot change the HTTP status: the response is already `200 OK` and
  the error UI arrives inside the stream (Next 16 streaming guide, "Status
  codes"); a failure before the first byte is a `500`.
- `/` and `/status` both render the module status (`ModuleStatus` of
  `features/status`: the text from the `ModuleStatus` query and the API status
  card, `GET /api/v1/health` from the browser). `PageHome` and `PageStatus` load
  no CV data; a failed text query leaves the card with its last-resort words.
  `/status` is not linked from the header.
- `/robots.txt` and `/sitemap.xml` are built per request by
  `features/crawler-files` (PS-4): only `APP_ENV=production` allows crawling,
  the sitemap lists the public pages, and `proxy.ts` skips both (no CSP nonce).

## Run

```bash
cp .env.example .env.local     # then adjust
pnpm --filter @abyss/web dev       # http://localhost:5174
```

The dev port is `DEV_SERVER_PORT` from the shell environment (default 5174; a
`.env.local` value is loaded too late to set it). The browser never calls
cms-api: it talks only to this origin (`/api/v1/*`), so the dev server has no
`/api` proxy. The Next server reaches cms-api through `APP_API_URL`.

`@abyss/form-commons` is consumed from its `dist/`, so build it once first
(`pnpm build` at the root does this through Turborepo's `^build`).

## Server and client code

- Server Components are the default. A file gets `'use client'` only for state,
  effects, handlers, browser APIs, TanStack Query, react-hook-form or any
  `@abyss/form-commons` import (form-commons has no `'use client'` directive,
  so import it only from client components).
- Code that reads server env or calls `APP_API_URL` imports `server-only`.
- The Next server never sends, receives or stores a user token. No Server
  Actions, Route Handlers or `cookies()` for auth: the browser calls the API
  with a Bearer token held in memory.
- `lenis` (MIT, no dependencies, pinned) is loaded only on a back-to-top press: `src/libs/PageScroll.ts` (`scrollPageToTop`) imports it on demand, so it is a separate chunk and never loads under `prefers-reduced-motion`. Code-driven scrolls go through that file (ADR 0030 decision 5).
- The app icon set (D27) is three files in `public/`, served as-is: `favicon.ico` (PNG images of 16, 32 and 48 px), `icon.png` (128 px, the source bytes) and `apple-touch-icon.png` (180 px). The root layout links all three (`metadata.icons`, paths in `APP_ICON_PATHS`) and `proxy.ts` skips the two PNGs, so they carry no nonce CSP.
- A new icon is made once from a new source PNG into the same file names and sizes, here and in `apps/cms-admin/public/` (no code change, no dependency): `cp <source> icon.png`; `sips -z 180 180 <source> --out apple-touch-icon.png`; `sips -z <n> <n> <source> --out f<n>.png` for 16, 32 and 48, then pack the three PNGs into `favicon.ico` (a 6-byte ICONDIR header, one 16-byte entry per image, then the PNG bytes) with a throwaway script, not committed.

## Config

- `src/configs/Browser.env.ts` reads `NEXT_PUBLIC_*` keys. They are inlined into
  the browser bundle at build time (so they are public, never secrets) and a
  missing `NEXT_PUBLIC_TURNSTILE_SITE_KEY` fails the build. No cms-api URL is
  ever baked into the bundle. The Turnstile secret key and the token check
  belong to cms-api; the BFF only forwards `turnstileToken` (shared human-check
  feature, D25).
- `src/configs/AppEnv.rules.ts` holds the `APP_ENV` value list (`development`,
  `staging`, `production`). `next.config.ts` fails `next build` / `next dev` when
  `APP_ENV` is missing or not in the list and inlines it as the build constant
  `APP_ENV_BUILD`; the runtime key `APP_ENV` (web Secret) stays live and must
  equal it, else start fails.
- `src/configs/Server.env.ts` (`server-only`) reads `APP_ENV` (it alone turns the mock
  fallback on, where not `production`), `APP_API_URL`,
  `APP_API_TOKEN` (required in production, `ak_live_...`, never logged or sent to the
  browser), `WEB_REVALIDATE_SECONDS` (optional override of every call's cache lifetime),
  `WEB_STATUS_PAGE_ENABLED` and the BFF keys (`WEB_ORIGIN`,
  `WEB_SESSION_SECRET`, `TRUST_PROXY_HOPS`,
  `CLIENT_IP_HEADER`, `WEB_GTM_ID` (optional Google Tag Manager container ID; unset = no tag and no banner; never on `/cv`; needs the published `module-consent` text; the root layout renders `ConsentGate` only when the request carries the matching `x-tag-manager-id` and a nonce; `@next/third-parties` is pinned to the same version as `next`), `WEB_MEDIA_ORIGIN` (optional, one `https://host[:port]` media origin
  added to the CSP `img-src`, the richtext image check and the header icon check), and the test-stack-only `BFF_AUTH_RATE_LIMIT_IP` and
  `ALLOW_BFF_RATE_LIMIT_OVERRIDE`) at runtime. An invalid value stops the server at
  start (`src/instrumentation.ts`). It is not run during `next build`.
- Every key is documented in [`.env.example`](.env.example).
- `src/configs/endpoints.ts` is the single map of API paths.
- User-facing text comes from the cms-api content types (`moduleAuth`, `pageStatus`,
  `author`, `cvCommonText`) through the content features, never from literals.
- `configs/**` may use pure helpers (`StripTrailingSlashes`,
  `SafeLinkTarget`) but never `apis/client/Api.client` or a feature (ESLint). Error
  codes live with their feature constants (`Auth.constants`,
  `Reviewer.constants`); third-party origins in `Security.constants`.
- `src/utils/SafeLinkTarget.rules.ts` decides what may be an `href` (http(s) URL or
  same-origin path); `optionalLinkTarget` in `RequireEnv.rules.ts` uses it.
- `features/reviewer/Reviewer.queries.ts` owns the reviewer API instance, the
  query key and `useReviewerEnabled()` (anonymous visitor plus Turnstile site
  key only).
- `src/apis/server/graphql/Graphql.server.ts` (`server-only`) is the one way a Server Component
  reads content: `fetchGraphql(document, variables)` posts to
  `${APP_API_URL}/graphql` with JSON headers only (no `Authorization`, no
  cookie, no client IP), so the page holds what the `public` role may read.
  Caching uses the fetch data cache, `next: { revalidate }` (the default, or the `WEB_REVALIDATE_SECONDS` override)
  (Next 16 without Cache Components; 0 turns it off). Any failure of a visitor-token read throws one
  `WebApiError` (`GraphqlResponse.rules.ts`, source `cms-api-graphql`, `operation` the operation name),
  never the server message or the variables.
- `src/apis/client/Graphql.client.ts`: `requestGraphql(document, variables, accessToken)`
  for the browser, over the Axios instance, with the Bearer token from
  `useWebSession`. Same error type.
- `src/libs/html-parser/`: the new HTML renderer (WEB-15, D34): `HTMLParser` component (`content`, `component`, `className`), `HTMLParserProvider` (image origins from the root layout), `hasHtmlText` (server) and `sanitizeHtml`, over `isomorphic-dompurify` and `html-react-parser`. Callers move to it in HP-2 to HP-4; the old sanitizer below goes in HP-6.
- `src/utils/SafeRichtext.rules.ts`: `sanitizeRichtext(html)` (DOMPurify; browser
  and tests). Its allowlist mirrors the cms-api storage sanitizer (D13): palette colour on `span`, alignment on `p`/`h1`-`h6`, and `img` only from `CLOUDINARY_IMAGE_ORIGIN` with a UUID `data-media-id`; the palette and alignments are pinned in `PublicConstants.contract.test.ts`. On the
  server use `SafeRichtext.server.ts` (`sanitizeRichtextOnServer`, DOMPurify over
  jsdom), a separate file so jsdom never reaches a client chunk.
- `src/apis/client/Api.client.ts` exports `clientApi` (`get`, `post`, `put`, `patch`,
  `delete`), the browser's only API: base fixed to the BFF path, paths from
  `BFF_ENDPOINTS`, no token, no mock. It strips trailing slashes from every
  request path (SPEC §6), so no proxy can answer with a redirect.

Styling: Tailwind v4 through `@tailwindcss/postcss` with the form-commons theme
(`src/assets/styles/global.css`, the only stylesheet `src/app/layout.tsx` imports; it pulls in `base.css` and `app.css`). Components use semantic
tokens only (`bg-card`, `text-muted-foreground`).

## Sign-in and session

- The header "Sign in" opens `WebLoginDialog` (email + password, then the 2FA
  code when the account has it). Calls go from the browser to this origin's
  BFF (`/api/v1/auth/*`); the BFF talks to cms-api and keeps the tokens in
  sealed cookies.
- `features/session` owns the session: `useWebSession` and `WebSessionProvider`
  (mounted in `src/components/layouts/AppProviders.tsx`), the auth API and the one
  `PrivilegedAccessError`. `features/auth` (sign-in dialog) and
  `features/reviewer` build on it and never import each other; `components/layouts/AccountMenu`
  composes them. Lint bans deep imports between features and test fixtures in
  production code; `src/FeatureTiers.architecture.test.ts` fails on a directory cycle. The
  provider keeps the access token in memory only, tries one silent refresh on mount,
  and exposes `status`, `user`, `getAccessToken()`, sign-in, 2FA and sign-out.
- Reader roles only: after each sign-in or refresh, `/auth/me` `permissions`
  (`subject:action`) is checked. Any action other than `read` (editor, admin,
  owner) is privileged: the token is dropped, the web stays anonymous and the
  dialog points to the admin console. A missing list counts as privileged.
  A failed sign-out keeps the session and shows an error to retry.
- The CV page (`useCvContent`) refetches its GraphQL document with the
  account's Bearer token after sign-in; a reviewer session does the same.

## Reviewer access

- The header shows "Reviewer access" to anonymous visitors when cms-api's
  public `GET /reviewer/status` says the owner switched it on **and**
  `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is set (build-time, public, optional). While
  cms-api's `REVIEWER_FEATURE_ENABLED` is off, that call answers
  `404 REVIEWER_FEATURE_OFF`, which reads as "not enabled" (button hidden).
- `ReviewerAccessDialog` (client component, form-commons + react-hook-form) has
  three steps: role (Recruiter, Peer / colleague, Other), purposes (Hiring,
  Project scoping, Networking, Other) and notes + Turnstile. No personal data
  is asked. `POST /reviewer/sessions` goes from the browser; the 24 h access
  token is held by `useWebSession` in memory (`kind: 'reviewer'`), never in
  storage and never sent to the Next server. There is no refresh cookie, so a
  reload ends the review; "End review" drops the token locally. The dialog
  only handles step navigation and submit; each step is its own component
  (`RoleStep`, `PurposesStep`, `NotesStep`), form values and `toSessionInput`
  live in `Reviewer.form.ts`.
- Turnstile loads through `next/script` only while the dialog's last step is
  open (`challenges.cloudflare.com`, constant `TURNSTILE` in
  `src/configs/Security.constants.ts`). The CSP allows that origin in
  `script-src` and `frame-src`; `next/script` stamps the request nonce on it.
- The CV page refetches with the reviewer token (`useCvContent`), so the
  reviewer sees the reviewer profile's masking.

## Docker

```bash
docker build -f apps/web/Dockerfile --build-arg NEXT_PUBLIC_TURNSTILE_SITE_KEY=<site key> -t abyss-web .
docker run -e APP_API_URL=http://cms-api:3000/api/v1 -e APP_API_TOKEN=<token> -p 8080:8080 abyss-web
```

Multi-stage: `turbo prune`, a frozen install, `turbo run build`, then the
standalone server (`.next/standalone`, `.next/static`, `public/`) on Node as
the non-root `node` user. The build fails without `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and without a valid `APP_ENV` build arg.
Runtime env: `APP_ENV` (must equal the build value), `APP_API_URL`, `APP_API_TOKEN` (required in production), `WEB_REVALIDATE_SECONDS` (optional), `WEB_STATUS_PAGE_ENABLED`,
`WEB_ORIGIN`, `WEB_SESSION_SECRET`, `TRUST_PROXY_HOPS`, `CLIENT_IP_HEADER`
(smoke and dev stacks only, never deploy config: `BFF_AUTH_RATE_LIMIT_IP`, `ALLOW_BFF_RATE_LIMIT_OVERRIDE`)
(`/status` is served only when `true`), `WEB_PORT` (default 8080). `HEALTHCHECK` requests `/health`. The server also answers `/health/live` (this server alone) and `/health/ready` (also cms-api's live check, 503 when it fails or takes over 2 s), both `no-store` and outside the CSP. Telemetry is off (`NEXT_TELEMETRY_DISABLED=1`).

## Scripts

| Script      | What it does                                                                                |
| ----------- | ------------------------------------------------------------------------------------------- |
| `dev`       | Next dev server (Turbopack)                                                                 |
| `build`     | Production build into `.next/` (standalone output)                                          |
| `start`     | Next production server on `WEB_PORT`                                                        |
| `test`      | Vitest + Testing Library (jsdom)                                                            |
| `lint`      | Oxlint (base-config + react, jsx-a11y, vitest) then ESLint (base-config, react-hooks, Next) |
| `typecheck` | `next typegen`, then `tsc --noEmit`                                                         |

The `abyss/file-names` ESLint rule (ADR 0008, run by `pnpm lint`) fails on a file or folder under `src/` and `test/` that breaks the naming rule. Next.js framework files (`page.tsx`, `layout.tsx`, `proxy.ts`, ...) and route-segment folders (`[slug]`, `(group)`, `@slot`) are allowed; the Next.js names are `frameworkFileNames` in `eslint.config.mjs`.

## Security headers (SPEC D17)

- `src/proxy.ts` makes a fresh nonce per request and sets
  `Content-Security-Policy` on the forwarded request (Next.js stamps the nonce
  on its scripts) and on the response. The policy is built in
  `src/utils/ContentSecurityPolicy.rules.ts`: `script-src 'self' 'nonce-<n>'
'strict-dynamic'` + the Turnstile origin (`TURNSTILE_ORIGIN` of form-commons), `style-src 'self' 'nonce-<n>'` with
  `style-src-attr 'unsafe-inline'`, `connect-src 'self'` (plus
  `ws:` in dev), `img-src` with Cloudinary,
  `frame-src` Turnstile, `frame-ancestors 'none'`. Dev adds `'unsafe-eval'` and
  `ws:`. Origins and header values are constants in `src/configs/security*.ts`.
- Where `WEB_GTM_ID` is set and the path is outside `/cv`, the proxy adds the tag manager
  sources (`TAG_MANAGER_CSP_SOURCES`: `googletagmanager.com` to `script-src`, `img-src` and
  `connect-src`, Google Analytics hosts to `img-src` and `connect-src`) after each directive's
  own sources; every other request keeps the policy unchanged.
- Radix dialogs inject a scroll-lock `<style>` through react-remove-scroll-bar;
  `components/layouts/CspNonce.tsx` passes it the request nonce (`get-nonce` `setNonce`) so
  `style-src` stays nonce-only.
- `next.config.ts` adds HSTS, `nosniff`, `Referrer-Policy`, `Cross-Origin-Opener-Policy: same-origin`, a deny-all `Permissions-Policy` and `X-Frame-Options: DENY` to every route.
- The proxy matcher skips `/api/`, `/_next/static`, `/_next/image` and
  prefetches. The root layout awaits `connection()`, so every page renders per
  request (the server data cache still applies).
- `scripts/smoke.sh` asserts the headers, the nonce match and a fresh nonce
  per response.

# @abyss/web

Public site. Next.js 16 (App Router) with React 19, run by Node in its own
container behind Traefik at `<domain>`. The browser calls only this origin (the
BFF under `/api/v1`); cms-api is on `admin.<domain>`. Decisions: [ADR 0004](../../docs/adr/0004-web-nextjs-app-router.md).

Routes:

- `/about-me`, `/about-me/projects`, `/about-me/projects/<documentId>` and
  `/about-me/personal` are the About me pages (`views/about-me`,
  `views/projects`, `views/project`, `views/project-personal`; flow
  [about-me](../../docs/flows/about-me/SPEC.md)).
- `/cv` and `/cv/<documentId>` (any one segment but `b`) are the not-found page inside the `/cv` layout (`app/cv/page.tsx`,
  `app/cv/[documentId]/page.tsx`: one answer for every miss, public-site PS-5). `GET /api/v1/cv/<id>` is
  not a route: it answers 404 with `X-Robots-Tag`.
- `/cv/b/<documentId>` is the CV-B page of the signed-in owner (public-site PS-9, PS-10). `app/cv/b/[documentId]/page.tsx`
  renders `views/cv-type-b/PageCvB`: not-found for a malformed id or a session that is not the owner's,
  else the client shell `PageCvBClient`, which reads `GET /api/v1/cv/b/{documentId}` (BFF,
  `answerCvBRead`, owner only) and shows the CV-B; `/cv/b` alone is not-found. It carries the
  same no-index and private cache headers as the rest of `/cv`.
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
  the sitemap lists the public pages that answer now and are not hidden from
  search, and `proxy.ts` skips both (no CSP nonce).

## Run

```bash
cp .env.example .env.local     # then adjust
pnpm --filter @abyss/web dev       # http://localhost:5174
```

The dev port is `DEV_SERVER_PORT` from the shell environment (default 5174; a
`.env.local` value is loaded too late to set it). The browser never calls
cms-api: it talks only to this origin (`/api/v1/*`), so the dev server has no
`/api` proxy. The Next server reaches cms-api through `APP_API_URL`.

`@abyss/form-commons` and `@abyss/ab-slider` are consumed from their `dist/`, so
build them once first (`pnpm build` at the root does this through Turborepo's
`^build`).

## Server and client code

- Server Components are the default; `'use client'` only where state, effects or
  browser APIs need it (and for any `@abyss/form-commons` import).
- The browser calls only this origin (`/api/v1/auth/*`, `/api/v1/session`,
  `/api/v1/cv/b/{documentId}`, `/api/v1/health`). `src/apis/server/` is the only
  code that talks to cms-api ([module doc](../../docs/modules/web/apis-server.md)).
- Server reads use GraphQL with the server-only token `APP_API_TOKEN`, cached
  for 180 s by default (`WEB_REVALIDATE_SECONDS` overrides).
- Richtext renders through `src/lib/html-parser/`
  ([module doc](../../docs/modules/web/html-parser.md)).
- Code-driven scrolls go through `src/lib/page/PageScroll.ts`; `lenis` is loaded
  on demand, for the smooth wheel scroll of the About me pages (none under
  reduced motion) and for a back-to-top press.
- Icons are `public/favicon.ico`, `icon.png` and `apple-touch-icon.png` (D27);
  replace them here and in `apps/cms-admin/public/` together.
- Styling: Tailwind v4 with the form-commons theme
  (`src/assets/styles/global.css`); semantic tokens only.
- Module docs: [docs/modules/web/](../../docs/modules/web/).

## Config

- `src/config/env/Browser.env.ts`: `NEXT_PUBLIC_*` keys, inlined at build time
  (public). A missing `NEXT_PUBLIC_TURNSTILE_SITE_KEY` fails the build.
- `src/config/env/AppEnv.rules.ts`: the `APP_ENV` values (`development`,
  `staging`, `production`). The build inlines it as `APP_ENV_BUILD`; the runtime
  value must match.
- `src/config/env/Server.env.ts`: runtime keys, checked at server start.
- Every key is listed in [`.env.example`](.env.example) and
  [env-vars.md](../../docs/global/reference/env-vars.md).
- `src/config/http/Api.endpoints.ts` is the map of API paths.
- Page text comes from cms-api content types.

## Sign-in and session

- "Sign in" opens `WebLoginDialog` (email and password, then the second factor
  when the account has it), protected by Turnstile.
- The BFF keeps the tokens in an AES-256-GCM sealed cookie and refreshes them on
  the server; the browser never holds a token.
- Accounts with management permissions other than the owner are refused.
- `/cv/b/<documentId>` is readable by the signed-in owner only.
- Details: [session](../../docs/modules/web/session.md),
  [auth](../../docs/modules/web/auth.md).

## Docker

```bash
docker build -f apps/web/Dockerfile --build-arg APP_ENV=production --build-arg NEXT_PUBLIC_TURNSTILE_SITE_KEY=<site key> -t abyss-web .
docker run -e APP_ENV=production -e APP_API_URL=http://cms-api:3000/api/v1 -e APP_API_TOKEN=<token> \
  -e WEB_ORIGIN=https://<domain> -e WEB_SESSION_SECRET=<32+ bytes> -p 8080:8080 abyss-web
```

Multi-stage: `turbo prune`, a frozen install, `turbo run build`, then the
standalone server (`.next/standalone`, `.next/static`, `public/`) on Node as
the non-root `node` user. The build fails without `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and without a valid `APP_ENV` build arg.
Runtime env: `APP_ENV` (must equal the build value), `APP_API_URL`, `APP_API_TOKEN` (required in production), `WEB_REVALIDATE_SECONDS` (optional),
`WEB_ORIGIN`, `WEB_SESSION_SECRET`, `WEB_BFF_PROOF_SECRET` (optional), `TRUST_PROXY_HOPS`, `CLIENT_IP_HEADER`,
`WEB_MEDIA_ORIGIN`, `WEB_GTM_ID`, `WEB_PORT` (default 8080); smoke and dev stacks only, never deploy config:
`BFF_AUTH_RATE_LIMIT_IP`, `ALLOW_BFF_RATE_LIMIT_OVERRIDE`, `ALLOW_HTTP_MEDIA_ORIGIN`. `HEALTHCHECK` requests `/health`. The server also answers `/health/live` (this server alone) and `/health/ready` (also cms-api's live check, 503 when it fails or takes over 2 s), both `no-store` and outside the CSP. Telemetry is off (`NEXT_TELEMETRY_DISABLED=1`).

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
  `src/lib/security/ContentSecurityPolicy.rules.ts`: `script-src 'self' 'nonce-<n>'
'strict-dynamic'` + the Turnstile origin (`TURNSTILE_ORIGIN` of form-commons), `style-src 'self' 'nonce-<n>'` with
  `style-src-attr 'unsafe-inline'`, `connect-src 'self'` (plus
  `ws:` in dev), `img-src` with `https:` (external richtext images, D38), `data:`, `blob:`, Cloudinary and `WEB_MEDIA_ORIGIN` when set,
  `frame-src` Turnstile, `frame-ancestors 'none'`. Dev adds `'unsafe-eval'` and
  `ws:`. Origins and header values are constants in `src/config/security/`.
- Where `WEB_GTM_ID` is set and the path is outside `/cv`, the proxy adds the tag manager
  sources (`TAG_MANAGER_CSP_SOURCES`: `googletagmanager.com` to `script-src`, `img-src` and
  `connect-src`, Google Analytics hosts to `img-src` and `connect-src`) after each directive's
  own sources; every other request keeps the policy unchanged.
- Radix dialogs inject a scroll-lock `<style>` through react-remove-scroll-bar;
  `components/layouts/shell/CspNonce.tsx` passes it the request nonce (`get-nonce` `setNonce`) so
  `style-src` stays nonce-only.
- `next.config.ts` adds HSTS, `nosniff`, `Referrer-Policy`, `Cross-Origin-Opener-Policy: same-origin`, a `Permissions-Policy` that turns off camera, microphone, geolocation and payment, and `X-Frame-Options: DENY` to every route.
- The proxy matcher skips `/api/`, `/_next/static`, `/_next/image`, the app
  icons, `robots.txt`, `sitemap.xml` and the `/health` routes; prefetches run
  it too. The root layout awaits `connection()`, so every page renders per
  request (the server data cache still applies).
- `scripts/smoke.sh` asserts the headers, the nonce match and a fresh nonce
  per response.

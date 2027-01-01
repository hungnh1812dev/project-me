---
flow: public-site
modules: apps/cms-api/src/modules/graphql, apps/web/src/apis/server, apps/cms-api/src/modules/documents, apps/cms-api/src/modules/access, apps/cms-api/src/modules/health, apps/web/src/views/cv-type-b, apps/web/src/features/cv, apps/web/src/features/status, apps/web/src/views/status, apps/web/src/features/session, apps/web/src/features/crawler-files, apps/web/src/features/site-header, apps/web/src/features/consent, apps/web/src/features/site-theme, apps/web/src/features/site-footer, apps/web/src/features/page-metadata, apps/cms-api/src/modules/content-engine
---

# Public site: flow

Part of the [project spec](../../../SPEC.md). Flow `public-site`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Actors

- **Visitor**: anonymous, or signed in on the web site ([sign-in](../sign-in/FLOW.md)).
- **web server (Next.js)**: renders pages, runs the BFF, reads cms-api on `APP_API_URL`.
- **cms-api graphql**: the read-only GraphQL API.

## Steps

1. The visitor opens a link `/cv/b/<documentId>` the owner shared (PS-5, PS-9); the Next server renders the not-found page (HTTP 404) when the id is malformed or the visitor is not the signed-in owner, else the `PageCvB` page (labels only, no CV data) with a per-request CSP nonce (D17); the owner's browser reads the CV through `GET /api/v1/cv/b/{documentId}` with the session (D21) and shows the CV, the not-found message or the no-CV-live text (PS-2, PS-10). The owner who signs in from the header on a CV link gets the page again with the CV. Every `/cv` response carries the no-index and no-store headers of PS-5; any other path under `/cv`, the retired CV-A address `/cv/<documentId>` included, is the not-found page (PS-19).
2. The server posts the page's GraphQL operations (PS-1) to `/api/v1/graphql` with `APP_API_TOKEN` (WEB-2); cms-api applies limits, builds the schema for the actor's readable types and resolves through `DocumentsQueryService` (masked).
3. Next.js caches each answer for its own revalidate seconds (default 180 s, WEB-4); where WEB-5 allows, a failed query (a null single type included) comes from the mocks; an empty list never does.
4. Richtext is sanitized again with DOMPurify when rendering (D13).
5. The homepage `/` and `/status` show only the module status card, which polls `GET /api/v1/health` and loads no CV data (D21, Q-BFF2, Q-PS5).
6. A crawler reads `/robots.txt`, follows its `Sitemap:` line to `/sitemap.xml` and reads the pages listed there (`/`, `/status` and the published About me pages); a crawler that keeps to `robots.txt` never fetches `/cv` in production (`Disallow: /cv`); a browser fetches `/favicon.ico`. The web server answers all three itself; only the sitemap reads cms-api, to know which About me pages are published and which pages ask to stay out of search (PS-4). On the admin host, cms-admin's `/robots.txt` disallows everything (PS-4).
7. On a CV, the visitor presses the print button; the browser opens its print dialog and prints, or saves as PDF, the CV as shown, in the print layout of the reference; the site header and every control stay off the paper (PS-7). Nothing is sent to the server. On a CV-B the owner may first switch the photo, the dark header, the featured-project-first order and the black-and-white screen preview in the page toolbar; the choices last for that page view only and the print follows the photo, header and order choices, never the grayscale preview (PS-13). A CV-B prints in its own layout by the print rules of PS-9.
8. The hosting's OneShield sends `GET /health` to `<domain>` every 10 s; the web server answers 200 `{"status":"ok"}` itself, without a cms-api call; the image health check uses the same route and the pod probes `/health/live`; `/health/live` and `/health/ready` are reached in the cluster only (the proxy answers them with 403) and `/health/ready` asks cms-api (PS-8, global RULES "Health routes").
9. With `WEB_GTM_ID` set, the proxy turns the tag manager on for a page outside `/cv` (its CSP gets the Google sources) and the server render reads the consent text (PS-14). In the browser, a visitor without a valid stored choice sees the consent banner; Accept stores the choice and loads Google Tag Manager with the request nonce, Reject stores it and loads nothing of Google; the settings button at the page bottom reopens the banner, and Reject after Accept deletes the analytics cookies and reloads (PS-15). On `/cv`, with the key unset or without the text, none of this happens.

```mermaid
sequenceDiagram
  participant W as web server (Next.js)
  participant M as body limit 32 KiB
  participant DA as DocumentAuthGuard
  participant X as Graphql.executor
  participant RS as Document.resolver
  participant Q as DocumentsQueryService
  W->>M: POST /api/v1/graphql (APP_API_TOKEN, APP_API_URL)
  M->>DA: Bearer API token: public-profile scope
  DA->>X: execute(query, variables, actor)
  X->>X: parse + limits (2000 tokens, depth 8, 5 roots, 500 nodes)
  X->>X: schema for the actor's readable types (hidden = unknown), validate
  X->>RS: root field per content type
  RS->>Q: get / list, exactly the REST read path
  Q-->>RS: serialized, masked record
  RS-->>X: data
  X-->>W: data + errors (REST error codes), no-store
  Note over W: cached by Next.js per call (default 180 s)
```

### The owner reads a CV

```mermaid
sequenceDiagram
  actor O as Browser
  participant W as web server
  participant API as cms-api
  O->>W: GET /cv/b/documentId
  alt id malformed or not the signed-in owner
    W-->>O: not-found page (404)
  else owner
    W-->>O: page with labels only, no CV data
    O->>W: GET /api/v1/cv/b/documentId (session)
    alt no session
      W-->>O: 401 BFF_SESSION_REQUIRED
    else not the owner, or unknown or unpublished id
      W-->>O: 404 BFF_NOT_FOUND
    else published CV
      W->>API: GraphQL pageCvB with the owner's access token
      API-->>W: CV data
      W-->>O: CV, printable in the browser
    end
  end
```

### Analytics consent

```mermaid
stateDiagram-v2
  [*] --> NoTag: WEB_GTM_ID unset, no consent text, or a /cv page
  [*] --> Banner: no valid stored choice
  [*] --> Granted: stored Accept
  [*] --> Denied: stored Reject
  Banner --> Granted: Accept, tag manager loads
  Banner --> Denied: Reject, nothing of Google loads
  Granted --> Banner: settings button
  Denied --> Banner: settings button
  Banner --> Denied: Reject after Accept, delete analytics cookies, reload
```

## Modules in this flow

<!-- flow-modules:start (generated by .claude/bin/module-index from `modules:`; edit only the Role column) -->
<!-- prettier-ignore-start -->

| Module | Role in this flow | Doc |
|---|---|---|
| `apps/cms-api/src/modules/graphql` | Read-only GraphQL endpoint over document reads (D18) | [graphql.md](../../modules/graphql.md) |
| `apps/web/src/apis/server` | Server RESTful and GraphQL layers: API token, per-call cache, mock fallback (WEB-1..WEB-5) | [apis-server.md](../../modules/web/apis-server.md) |
| `apps/cms-api/src/modules/documents` | `DocumentsQueryService`, the one read path | [documents.md](../../modules/cms-api/documents.md) |
| `apps/cms-api/src/modules/access` | Document auth guard, public field profile, masking | [access-control.md](../../modules/access-control.md) |
| `apps/cms-api/src/modules/health` | Health endpoints behind the status card | [health.md](../../modules/cms-api/health.md) |
| `apps/web/src/views/cv-type-b` | CV-B page: owner toolbar, sheet and sections (PS-9, PS-13) | [cv-type-b.md](../../modules/web/cv-type-b.md) |
| `apps/web/src/features/cv` | What the CV page is built from: labels, profile, id check, owner render and read | [cv.md](../../modules/web/cv.md) |
| `apps/web/src/features/status` | Service status card (`GET /api/v1/health`) and the web's `/health` routes (PS-8) | [status.md](../../modules/web/status.md) |
| `apps/web/src/views/status` | Status view | [views-status.md](../../modules/web/views-status.md) |
| `apps/web/src/features/session` | Who is signed in, for `GET /api/v1/cv/b/{documentId}` | [session.md](../../modules/web/session.md) |
| `apps/web/src/features/crawler-files` | `robots.txt` and `sitemap.xml`, per request (PS-4) | [crawler-files.md](../../modules/web/crawler-files.md) |
| `apps/web/src/features/site-header` | The header query: app name, navs and sub navs (PS-1) | [site-header.md](../../modules/web/site-header.md) |
| `apps/web/src/features/consent` | Consent banner, stored choice and the tag after Accept (PS-15) | [consent.md](../../modules/web/consent.md) |
| `apps/web/src/features/site-theme` | Site theme choice, first paint and the theme button (WEB-14) | [site-theme.md](../../modules/web/site-theme.md) |
| `apps/web/src/features/site-footer` | Site footer text, its shown links and the floating quick links (PS-17, PS-18) | [site-footer.md](../../modules/web/site-footer.md) |
| `apps/web/src/features/page-metadata` | The one owner of the head tags of a public page: merges the stored metadata, the page defaults and the site metadata (WEB-16) | [page-metadata.md](../../modules/web/page-metadata.md) |
| `apps/cms-api/src/modules/content-engine` | The `linkOnly` type option in the registry (CM-13) | [content-engine.md](../../modules/cms-api/content-engine.md) |

<!-- prettier-ignore-end -->
<!-- flow-modules:end -->

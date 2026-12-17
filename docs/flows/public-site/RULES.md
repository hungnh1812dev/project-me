# Public site: rules

Part of the [project spec](../../../SPEC.md). Flow `public-site`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

Rules of this flow only. Rules it shares with other flows are in the files under "Also follows"; read them too. A decision id (`D..`) is indexed in [DECISIONS.md](../../global/DECISIONS.md).

## Must

1. GraphQL authz is the REST read path, not a copy: `DocumentAuthGuard`, then `DocumentsQueryService` unchanged; no other data path (D18).
2. Keep the GraphQL limits, introspection off in production and `Cache-Control: no-store` (D18).
3. The homepage `/` and `/status` show only the module status and load no CV data; each CV is served on `/cv/<documentId>` only (D21, Q-BFF2, Q-PS5, PS-5, criteria 25, 31).
4. The web reads a `page-cv-a` by the `documentId` of the URL only, never through a list, and only for the signed-in owner through the BFF with the owner's token; a malformed id, and every id for a visitor who is not the signed-in owner, gets the not-found page (HTTP 404); for the owner an unknown or unpublished id gets the one not-found message, a failed read the no-CV-live state; `/cv/<documentId>` never answers 500 (PS-2, PS-5, PS-10).
5. Every response under `/cv` carries `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet`, the same robots meta tag and `Cache-Control: private, no-store`; the BFF answers of `/api/v1/cv/<documentId>` and `/api/v1/cv/b/<documentId>`, errors included, carry the same `X-Robots-Tag`; production `robots.txt` disallows `/cv` and the sitemap lists no `/cv` path (PS-4, PS-5).
6. Page content reads use `APP_API_TOKEN`, whose read profile is the `public` role's and no wider (WEB-2); only `owner` reads `page-cv-a`, `page-cv-b` and `cv-profile`: the `*` wildcard never covers an owner-only type, only a row naming the slug grants one (PS-10, Q-CVS5).
7. CV and profile data reach the browser only through the BFF CV routes for the signed-in owner: never in the server-rendered HTML, never read with `APP_API_TOKEN`, never cached, never mocked; a sign-out drops them from the page (PS-10).
8. A `page-cv-b` on `/cv/b/<documentId>` keeps rules 4 and 5 and Must never 2 exactly as a `page-cv-a` does: read by the `documentId` of the URL only, link-only (CM-13), the one not-found answer, the `/cv` headers, the owner only (PS-9, PS-10).
9. `/cv/b/<documentId>` keeps the ATS rules of PS-9: one column in document order, every word real text, standard headings and lists, no spaced-out letters, skills as text, links printed as their full address.
10. Google Tag Manager is the one third-party tag of the site: only the consent gate renders it, only after the visitor's Accept, inside `<body>` and with the request's CSP nonce; the proxy alone decides per request whether it is on, from `WEB_GTM_ID` and the path, and the layout trusts only the header the proxy set (PS-14, PS-15).
11. A richtext field the web shows (today the CV richtext fields, `cvCommonText.noCvText`, the footer and not-found `description` and the consent `message`) is rendered only through `HTMLParser` (WEB-15), which sanitizes it with the D13 render allowlist where it renders, on the server and in the browser; loaders, BFF routes and views pass the stored value on and never sanitize it themselves. A value empty after sanitizing counts as no text, decided by the empty-text check of the same lib (WEB-15). Last-resort text (WEB-3) is plain text, never HTML (D13, D34, PS-1, PS-15, PS-17, Q-CTR4).

## Must never

1. Add GraphQL mutations or subscriptions (v2, [out of scope](../../../SPEC.md)).
2. Hand out a `page-cv-a` `documentId` anywhere a visitor or crawler can read it, other than the CV's own `/cv/<documentId>` page and its refetch (a page, a built-in header entry, the sitemap, a crawler file, a BFF answer, a log line, a printed page or its PDF title), or let an actor that only reads list a link-only type (CM-13, PS-5, PS-7).
3. Load the tag manager, a consent banner or any Google source in the CSP on a full load of `/cv` or a path under it; send any request to Google, or set a Google cookie, before Accept or after Reject; write the container ID or the banner text into web source (PS-14, PS-15).

## Also follows

- [global/RULES.md](../../global/RULES.md): richtext (D13), client IP (D7).
- [apps/cms-api/RULES.md](../../apps/cms-api/RULES.md): field-level reads (D3).
- [content-modeling/SPEC.md](../content-modeling/SPEC.md): link-only types (CM-13).
- [apps/web/RULES.md](../../apps/web/RULES.md): layers, web rules, BFF (D21), CSP (D17).

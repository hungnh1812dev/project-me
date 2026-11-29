---
summary: Success criteria (numbering kept) with the flow of each, and the testing strategy
replaces: §11, §12
---

# Acceptance

Part of the [project spec](../../SPEC.md). `§12-n` means success criterion n below. The tests that prove each criterion: [docs/modules/success-criteria.md](../modules/success-criteria.md).

## Success criteria (each one is an automated test)

1. The owner can be created once: by `owner:bootstrap` or by `POST /setup/owner` with the valid setup token. A second attempt by either path fails; concurrent attempts (route + CLI) give exactly one owner. The setup route answers 401 for a wrong token, 404 when no token is configured or an owner exists. No other HTTP route can create an owner.
2. No self-registration route (`POST /auth/register` → 404).
3. A reviewer session reads published content only; masked fields stay `***`; `status=draft` → 403; any write → 403.
4. A role without read on a field gets `***`/`null` plus `_maskedFields`. Filter or sort on that field → 400. A 409 conflict body for that role has no raw value of that field.
5. A PUT resending `"***"` for a masked field leaves the DB value unchanged. A PUT with a non-writable, non-masked field → 400.
6. After a token's creator loses `delete` permission, the token gets 403 on delete. Disabled creator → token gets 401.
7. An admin cannot change their own role's permissions, cannot assign `admin`/`owner`, and cannot manage another admin or that admin's tokens.
8. A spoofed `X-Forwarded-For` doesn't change the rate-limit key (with the documented hop count).
9. The 6th wrong OTP for a code fails even when correct. A 6th OTP issue within the hour → 429. Responses for unknown emails can't be told apart from known ones.
10. Reusing a rotated refresh token revokes the family. After a password reset, old access tokens → 401 on the next request.
11. A role/permission change takes effect on the next request (single replica).
12. Two concurrent publishes never produce two published rows (partial unique index). Publish with a stale `expectedVersion` → 409.
13. A file whose bytes don't match an allowlisted type → 415. SVG → 415. Stored images have no EXIF. Deleting a referenced file → 409.
14. Richtext `<img onerror>` / `<script>` is stripped when stored and not executed on web.
15. With `NODE_ENV=production`, startup fails when `MAIL_PROVIDER=console` or a secret is missing.
16. `page-cv-a.json` generates exactly the 6 tables in §8.2 (was `cv-page.json` with 8, removed 2026-11-15, public-site PS-3). A schema whose composed name exceeds 63 bytes fails generation with a clear error.
17. `POST /api/v1/auth/login/` (trailing slash) through the Traefik-like proxy test returns 200/401, never 3xx.
18. Every security event in D15 writes an `audit_logs` row, even when activity tracking is `none`.
19. GraphQL returns the same masked values and `_maskedFields` as REST for each role; filter/sort on an unreadable field → `FIELD_NOT_READABLE`; a hidden content type gives the same error as an unknown one; `status: DRAFT` as anonymous/reviewer → `FORBIDDEN`; introspection refused with `NODE_ENV=production`; each D18 limit rejects an over-limit query before any SQL runs.
20. With `REVIEWER_FEATURE_ENABLED` unset or `false`: each reviewer route → `404 REVIEWER_FEATURE_OFF`; a reviewer token issued while it was on → 401; the cleanup job is not started (D2a). _(Amended 2026-10-31: the web `/status` clause is retired with `WEB_STATUS_PAGE_ENABLED`, D21.)_
21. The public site's browser sends no request to the cms-api origin, and on the web origin every XHR/fetch under `/api/` is one of the BFF paths (api-contract "Web BFF"; e2e network log, compared by origin, D21); the web bundle and HTML contain no cms-api URL; `GET https://domain.com/health` through the proxy is answered by web (PS-8), and `/health/live` and `/health/ready` by the proxy itself with 403 (global RULES "Health routes" rule 4), never by cms-api (path amended 2026-11-24, cms-api API-3; answers amended the same day), and cms-admin reaches cms-api on `https://admin.domain.com/api/v1` (Q-BFF1); every `/bff/v1/*` path answers web's 404 with no BFF body and no redirect (amended 2026-11-06, web-api-path).
22. Web sign-in: the browser receives no access or refresh token (response bodies, `document.cookie`, storage); the only auth cookies are `__Host-abyss_web_session` / `__Host-abyss_web_2fa` with `HttpOnly; Secure; SameSite=Strict; Path=/` and no `Domain`; a tampered or swapped cookie counts as signed out; two parallel session reads with a due refresh keep the visitor signed in (no family revocation); a privileged account gets `403 BFF_PRIVILEGED_ACCOUNT` and no cookie; sign-out clears both cookies and the refresh token no longer works at cms-api.
23. Every state-changing BFF route refuses a foreign or missing `Origin` (403), a non-JSON body (415), a body over 8 KiB (413), unknown keys (400) and the 21st `auth` request from one IP within 60 s (429 with `Retry-After`); a spoofed `X-Forwarded-For` changes neither the BFF's rate-limit key nor the IP cms-api sees (with the documented hop count); no BFF response carries an upstream body, header, stack or URL.
24. Login, email code and 2FA verify refuse a missing, failed, reused or wrong-action Turnstile token before any cms-api call (`400 BFF_HUMAN_CHECK_FAILED`), and fail closed when siteverify is unreachable (503). _(Amended 2026-11-19, D25: cms-api refuses the token, `400 HUMAN_CHECK_FAILED` or `503 HUMAN_CHECK_UNAVAILABLE`, before any credential or database work; the BFF answers the same `BFF_HUMAN_CHECK_*` codes from cms-api's answer and no longer calls siteverify.)_
25. The web serves no reviewer entry; the homepage `/` and `/status` show only the service status card (`/status` added 2026-11-15, public-site Q-PS5), which reads `GET /api/v1/health` and loads no CV data, and each CV is served on `/cv/<documentId>` only (Q-BFF2; amended 2026-11-05, path 2026-11-06, link-only page 2026-11-19, criterion 31); web responses carry the D17 headers including `Cross-Origin-Opener-Policy`, `Permissions-Policy`, `X-Frame-Options: DENY` and a CSP whose `connect-src` is `'self'` (plus `ws:` in dev only).
26. cms-admin sign-in (§16 acceptance 4, 5): `POST /auth/login` with `rememberMe: true` sets `__Secure-abyss_rt` with `Max-Age=2592000`; with `false` or absent it is a session cookie (no `Max-Age`, no `Expires`); refresh and both 2FA paths keep the family's mode; a not-remembered refresh token presented 12 hours plus 1 s after its last rotation → 401 and the cookie is cleared, while a remembered one still rotates.
27. Web sign-in (§16 acceptance 10): unticked, with and without 2FA, `__Host-abyss_web_session` is a session cookie; ticked, it expires about 30 days from now; a BFF refresh keeps each mode; the browser still holds no access or refresh token (criterion 22).
28. The public site answers `/robots.txt`, `/sitemap.xml` and `/favicon.ico` with HTTP 200 and no nonce CSP (public-site PS-4, added 2026-11-16); `robots.txt` names the absolute sitemap URL and, in production, disallows `/api/` and, on any other stack, `/`; the sitemap lists exactly `/` and `/status` as absolute URLs on `WEB_ORIGIN`, each answering 200; `robots.txt` and `sitemap.xml` carry `Cache-Control: public, max-age=3600`; the admin host's `/robots.txt` disallows `/`.
29. Each cms-api route of D25 (login, 2FA verify, 2FA email challenge, owner setup, password reset code request, password reset) refuses a missing, failed, reused, wrong-form or wrong-host `turnstileToken` with `400 HUMAN_CHECK_FAILED` and, with no secret configured or siteverify unreachable, `503 HUMAN_CHECK_UNAVAILABLE`, before any credential check, database read, email or audit row; cms-admin login, 2FA step, `/setup` and `/reset-password` and the web sign-in dialog send a fresh token with each of those requests and show their texts for both codes (D25, added 2026-11-19).
30. Neither frontend holds the Turnstile secret (web server env, cms-admin build arguments, both bundles); the web app holds no link to, URL of or env key for cms-admin (`NEXT_PUBLIC_ADMIN_URL` gone from code, build, CI and stack scripts); a production cms-api refuses to start with the always-pass test secret without `ALLOW_TURNSTILE_TEST_SECRET=smoke`, or with a real secret and no `TURNSTILE_EXPECTED_HOSTNAME` (D25, WEB-12, added 2026-11-19).
31. A CV opens only by its link (public-site PS-5, PS-10, content-modeling CM-13): over REST and GraphQL on the admin host, an actor whose rows name `page-cv-a` with `read` only (a read-only role or API token) cannot list it (REST `403 DOCUMENT_LIST_NOT_ALLOWED`, GraphQL validation error) and still reads one published CV by `documentId`, while the owner and an actor with a write action named on `page-cv-a` can list it; anonymous, `guest`, `reviewer` and any actor without a row naming `page-cv-a` can neither list nor read it (REST `403 FORBIDDEN`, GraphQL validation error; Q-CVS5); `/cv/<documentId>` renders the published CV of that id for the signed-in owner (PS-10); `/cv`, a malformed, unknown or unpublished id, and any visitor who is not the signed-in owner answer the same HTTP 404 not-found page; every `/cv` response carries `X-Robots-Tag: noindex, nofollow, noarchive, nosnippet`, the same robots meta tag and `Cache-Control: private, no-store`; the production `robots.txt` disallows `/cv`; the sitemap and the web source hold no `/cv` path or `documentId`.

### By flow

| Flow                                                                   | Criteria                                                                                             |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [sign-in](../flows/sign-in/SPEC.md)                                    | 10, 17, 22, 24, 26, 27, 29                                                                           |
| [password](../flows/password/SPEC.md)                                  | 9, 10, 29                                                                                            |
| [owner-setup](../flows/owner-setup/SPEC.md)                            | 1, 29                                                                                                |
| [access-admin](../flows/access-admin/SPEC.md)                          | 2, 6, 7, 11                                                                                          |
| [content-modeling](../flows/content-modeling/SPEC.md)                  | 16, 31                                                                                               |
| [content-editing](../flows/content-editing/SPEC.md)                    | 4, 5, 12, 14                                                                                         |
| [media](../flows/media/SPEC.md)                                        | 13                                                                                                   |
| [public-site](../flows/public-site/SPEC.md)                            | 14, 19, 21, 25, 28, 30, 31                                                                           |
| [reviewer](../flows/reviewer/SPEC.md)                                  | 3, 20                                                                                                |
| [security-audit](../flows/security-audit/SPEC.md)                      | 18                                                                                                   |
| several flows ([RULES.md](RULES.md), [apps/web](../apps/web/RULES.md)) | 8 (client IP, D7), 15 (production guards, D17), 23 (BFF pipeline, D21), 29 and 30 (human check, D25) |

## Testing strategy

| Level       | Tool                                   | Where                           | Required for                                                                  |
| ----------- | -------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------- |
| Unit        | Jest (API), Vitest (UI)                | next to source, `*.spec.ts(x)`  | pure logic: policy evaluator, DSL compiler, generator, serializers, parsers   |
| Integration | Jest + Supertest + Testcontainers PG16 | `apps/cms-api/test/integration` | every endpoint: happy path, 401, 403, validation, plus the §12 security cases |
| Component   | Vitest + Testing Library               | `packages/form-commons`         | every exported component: props, a11y attributes, RHF integration             |
| E2E         | Playwright                             | `apps/e2e`                      | critical flows in §12 (login+2FA, edit+conflict, publish, reviewer, masking)  |

Coverage target: ≥ 80 % lines on `access`, `identity`, `documents` and `content-engine`. Every task in `tasks/todo.md` lands with its own tests; no "test phase" at the end.

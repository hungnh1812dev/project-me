# Web: deployment guide for DevOps

How to deploy `apps/web`, the public site, to production. This page collects the web-specific facts and links to the page that owns each detail; it does not repeat them. Entry point for the whole deployment: [devops-runbook.md](devops-runbook.md).

## 1. What web is

A Next.js server (standalone output) run by Node, as uid 1000, with no nginx in front ([kubernetes.md](kubernetes.md) section 4). It serves the public site on `https://<domain>` and a backend-for-frontend (BFF) under `<domain>/api/v1/*` that holds the visitor's sealed session cookies. It has no database. All its data comes from cms-api, called from the Node server only; the browser never calls cms-api.

## 2. Build and image

- Image: `ghcr.io/hungnh1812dev/project-me/web:<app version>`, built from `apps/web/Dockerfile` (build context is the repo root) by CI on an app tag `web@<x.y.z>`; image tags are immutable ([ci-cd.md](ci-cd.md) sections 3 and 4).
- Build args, baked into the browser bundle, so a change needs a new release image, never a restart ([ci-cd.md](ci-cd.md) section 3, [configmaps.md](configmaps.md) section 4):
  - `NEXT_PUBLIC_TURNSTILE_SITE_KEY`: required, public Cloudflare Turnstile site key; the build fails without it.
  - `APP_ENV`: required, `production` for every CI image (`staging` only for a locally built image: smoke stack, local registry); the build fails without it and in the `production` Environment with any other value; the same value goes in `web-secrets` and web refuses to start when the two differ.
- Both come from GitHub Environment variables ([ci-cd.md](ci-cd.md) section 5). The images set no secret.

## 3. Runtime

- Port: `WEB_PORT`, default `8080` (image default; the Service and Traefik use 8080).
- The image has a Docker `HEALTHCHECK` that requests `/health` on `127.0.0.1:$WEB_PORT`, answered by the web server alone (no cms-api call). Kubernetes ignores it; the pod probes (liveness and readiness `GET /health/live` on 8080, answered by the web server alone) are in [kubernetes.md](kubernetes.md) section 4, which holds the probes and resources. `/health/ready` asks cms-api's `/health/live` within 2 s and is for in-cluster checks only; only `/health` is public, and Traefik answers `/health/live` and `/health/ready` from outside with 403.
- One replica ([kubernetes.md](kubernetes.md) section 6).
- Start fails on an invalid value (see section 4), so a bad config shows as a crash-looping pod with the key name in the log.

## 4. Environment keys

Names and meaning only. Values for production: [configmaps.md](configmaps.md) section 4. Secrets: [secrets.md](secrets.md). Source of truth: `apps/web/.env.example`.

| Key                    | Where                   | Meaning                                                                                                                                                                                                                                                        |
| ---------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_API_URL`          | env, required           | cms-api base URL as the web pod reaches it inside the cluster (server only); replaces `API_INTERNAL_URL`                                                                                                                                                       |
| `WEB_ORIGIN`           | env, required           | exact origin of the site, no path; the BFF accepts state-changing requests only from this `Origin`                                                                                                                                                             |
| `WEB_SESSION_SECRET`   | `web-secrets`, required | key material sealing the session cookies; at least 32 bytes in production, else start fails                                                                                                                                                                    |
| `WEB_BFF_PROOF_SECRET` | `web-secrets`, optional | proof sent to cms-api on the calls the BFF makes for visitors; the same value as cms-api `WEB_BFF_PROOF_SECRET`; at least 32 bytes (`openssl rand -base64 48`); unset or different: cms-api records web sign-ins as `api` ([secrets.md](secrets.md) section 4) |
| `TRUST_PROXY_HOPS`     | env, default 1          | proxies in front of web; the visitor IP is the Nth address from the right of `X-Forwarded-For` ([traefik.md](traefik.md) section 3)                                                                                                                            |
| `CLIENT_IP_HEADER`     | env, optional           | header a trusted CDN sets to the visitor IP; wins over `X-Forwarded-For` when set                                                                                                                                                                              |
| `APP_API_TOKEN`        | `web-secrets`, required | cms-api API token (`ak_live_...`) that web sends as Bearer for page content; create it with a dedicated `guest`-role account and a read-only scope, so the `public` masks apply                                                                                |
| `APP_ENV`              | `web-secrets`, required | `production` for every CI image (`staging` only for a locally built image); must equal the build value (GitHub variable `APP_ENV`); not `production` turns the mock fallback on                                                                                |
| `WEB_MEDIA_ORIGIN`     | env, optional           | `https:` origin of the S3 media URL; unset: Cloudinary images only ([media-storage.md](media-storage.md))                                                                                                                                                      |
| `WEB_GTM_ID`           | env, optional           | Google Tag Manager container ID (`GTM-...`); unset: no tag manager and no consent banner; any other form stops the start                                                                                                                                       |
| `WEB_PORT`             | env, default 8080       | port the server listens on                                                                                                                                                                                                                                     |

Never set in deploy config (smoke and dev stacks only; production web refuses the rate-limit override without its `smoke` opt-in, but it does honour `WEB_REVALIDATE_SECONDS` if set): `BFF_AUTH_RATE_LIMIT_IP`, `ALLOW_BFF_RATE_LIMIT_OVERRIDE`, `ALLOW_HTTP_MEDIA_ORIGIN` (the `http:` media origin of the test stacks), `WEB_REVALIDATE_SECONDS` (the cache is 180 s per call without it). Removed keys to delete from the deploy repo: `TURNSTILE_SECRET_KEY`, `TURNSTILE_EXPECTED_HOSTNAME`, `ALLOW_TURNSTILE_TEST_SECRET` (cms-api verifies the human check, D25), the admin-URL build variable ([patch-web-0.3.0.md](../apps/web/patch-web-0.3.0.md)), `NEXT_PUBLIC_API_BASE_URL`, `WEB_STATUS_PAGE_ENABLED`, `API_INTERNAL_URL` ([configmaps.md](configmaps.md) section 4).

## 5. Routing (Traefik)

The whole `<domain>` host goes to the web Service on 8080; there is no cms-api route on `<domain>`. `<domain>/api/v1/*` is the web BFF, and any other `<domain>/api/*` answers 404 from web. Never StripPrefix, and no redirect on `/api/v1/*`. TLS ends at Traefik. Routes, priorities, client IP: [traefik.md](traefik.md) sections 1, 3 and 4.

## 6. Dependency on cms-api

- Web reaches cms-api through `APP_API_URL` (cluster DNS, port 3000). cms-api must accept ingress from the web pods: NetworkPolicy example in [kubernetes.md](kubernetes.md) section 4 (pod label `app: web`).
- Deploy order: cms-api first, then web ([release.md](release.md) section 2), so a new web never waits on an API still migrating.

## 7. Release, upgrade, rollback

- Release: [release.md](release.md) section 3. A web release is a new `<app version>` image, tagged by CI, with `APP_IMAGE_TAG` bumped in `web-sync-overlay.yaml` of the deploy repo ([ci-cd.md](ci-cd.md) section 4). Rolling update, `maxUnavailable: 0`.
- A change to a build arg or to `web-secrets`/env: build args need a new release; env and Secret changes need a pod restart ([release.md](release.md) section 2, step 3).
- Rollback: set `APP_IMAGE_TAG` for web back to the previous version in the deploy repo, or `git revert` the bump commit; do not use `kubectl rollout undo` ([release.md](release.md) section 5). Web holds no data, so a rollback has no schema effect.
- Rotating `WEB_SESSION_SECRET` signs every visitor out ([secrets.md](secrets.md) section 6).

## 8. Checks after a deploy

1. `kubectl -n <ns> rollout status deploy/web` finishes; the pod is `Running`, `READY 1/1`, restarts not climbing; the log has no env error naming a key.
2. `https://<domain>/` loads over HTTPS (HTTP redirects to HTTPS) and the browser console shows no CSP violations.
3. The header has no link to the admin site.
4. The sign-in dialog shows the Turnstile widget (site key baked in) and sign-in succeeds (BFF, `WEB_ORIGIN`, `WEB_SESSION_SECRET` work; cms-api checks the token).
5. `https://<domain>/api/unknown` answers 404 from web (no cms-api route on the public host).
6. The response carries no `X-Powered-By` header.
7. The Traefik access log shows real client IPs ([traefik.md](traefik.md) section 3).
8. Content on the home page is current after 180 s (the per-call data cache) once an editor publishes a change.
9. `curl -fsS https://<domain>/health` returns `{"status":"ok"}`; `https://<domain>/health/live` and `/health/ready` answer 403 from Traefik. In the cluster: `kubectl -n <ns> exec deploy/web -- wget -qO- http://127.0.0.1:8080/health/ready` returns `{"status":"ok"}` while cms-api answers.

## 9. What lives in the deploy repo

This repo gives the image, the contract and example manifests; the deploy repo owns the real ones. DevOps changes there:

- `web-sync-overlay.yaml` in `DEPLOYMENT_CLUSTER_PATH` with an `APP_IMAGE_TAG:` line ([ci-cd.md](ci-cd.md) section 4).
- The web Deployment and Service: env, probes, resources, `securityContext` ([kubernetes.md](kubernetes.md) section 4).
- Secret `web-secrets` with `WEB_SESSION_SECRET`, `APP_API_TOKEN`, `APP_ENV` and optionally `WEB_BFF_PROOF_SECRET` ([secrets.md](secrets.md)).
- The Traefik IngressRoute for `<domain>` to web:8080 and the HTTPS redirect ([traefik.md](traefik.md)).
- The cms-api NetworkPolicy that admits the web pods.
- GitHub Environment variable `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (the same site key as cms-admin's `VITE_TURNSTILE_SITE_KEY`) lives in this repo's GitHub settings, not the deploy repo.

# google-tag-manager

## Overview
Phase 1 "Consented tag manager on the public pages": an optional Google Tag Manager container (`WEB_GTM_ID`, production only) that loads only after the visitor accepts a consent banner. The banner text is published from cms-api through a new single type `module-consent`. No tag and no banner on any `/cv` path.

## Sub-features
- GTM-1 WEB_GTM_ID validated at start; the proxy adds the tag manager CSP sources off `/cv` only and removes any visitor-sent tag header.
- GTM-2 cms-api single type `module-consent` (message, accept, reject, settings) with migration 0032.
- GTM-3 web consent text query, server loader and mock.
- GTM-4 consent banner, stored choice (localStorage, 365 days) and the tag after Accept only.
- GTM-5 root layout renders the consent gate when the tag header and a nonce are present and the text is published.
- GTM-6 smoke and dev stacks seed and publish `module-consent`; WEB_GTM_ID passed through compose; smoke CSP check covers both key states; deploy docs, patch notes and CHANGELOG.
- Fixes: consent text loader (c2923ab7, found by qc), prefetch header gap and stale analytics cookies (afe17628, 7a28a8e1), module-consent in the e2e registry (1db473e5).

## Structure
- apps/cms-api/content (schema, migration, snapshot)
- apps/cms-api/test/integration
- apps/web/src (proxy, configs, utils, app layout, features/consent, apis mocks, crawler-files)
- apps/e2e/src and tests
- docker-compose.smoke.yml, scripts/smoke, pnpm-lock.yaml
- docs/apps/cms-api, docs/apps/web, docs/deployments, docs/flows/public-site, docs/global, docs/modules
- CHANGELOG.md

## Commits
- Head: 1db473e5e0b591b18cebe39eba7b9645a6b2507d
- Tasks: def40ab2, ff10b27a, eb970d2e, c67732a8, bdc5b4b6, f6d86dbe
- Fixes: 7a28a8e1, afe17628, c2923ab7, 1db473e5

## Resolved issues
- GTM-A-qc-1 (high): consent banner never rendered with the key set.
  - Problem: with WEB_GTM_ID set and the consent text available, the consent banner never rendered on any page.
  - Impact: visitors never saw the banner, so no choice could be stored and the tag never loaded.
  - Root cause: the loader checked the whole `data` object returned by `requireRootField` as if it were the text; the check was always false. The unit test mocked the inner text and hid it.
  - Fix applied: the loader destructures `consentText` before the check; the test mocks the `{ consentText }` shape (committed in c2923ab7).
- GTM-1-security#1 and GTM-4-security#1 (low/medium): no code change needed; re-checked and passed.

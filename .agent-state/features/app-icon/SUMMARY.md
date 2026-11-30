# App icon
Done: 2026-11-30 · Commits: 2e6053fe..22fe6216 · Apps / packages: apps/web, apps/cms-admin, apps/e2e, docs

## Overview
Web and cms-admin serve the D27 app icon set (favicon.ico, icon.png, apple-touch-icon.png) and link it from every page head. The web header bar shows the CMS `header.appIcon` when it is a usable https image on the Cloudinary origin, else the static icon. The cms-admin bar shows the static icon. cms-api and e2e changed no product code. ADR 0024 (letter-mark favicon) is superseded by D27.

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Web icon set and head links | Icon files, icon paths and head links on the web root metadata; proxy skips the icon files | AIC-1 (759b48f2) |
| CMS icon in the web header bar | Header bar shows the CMS app icon, else the static icon | AIC-2 (38e0afe7) |
| cms-admin icon set | Icon files, head links and the bar mark in the side menu and top bar | AIC-3 (b585d409) |
| Spec and e2e checks | D27, PS-4, PS-11, ADM-13 in the specs; e2e checks the icon files on both hosts | 09c775f6, 22fe6216 |

## Structure
```
apps/web/
  public/            favicon.ico, icon.png, apple-touch-icon.png (new)
  src/app/           layout.tsx, layout.test.tsx
  src/configs/       Api.endpoints.ts
  src/proxy.ts, proxy.test.ts
  src/components/layouts/   SiteHeader.tsx, SiteHeader.test.tsx
  src/features/site-header/ SiteHeader.graphql.ts, SiteHeader.server.ts (+ tests), mocks/SiteHeader.mock.ts
  README.md
apps/cms-admin/
  public/            favicon.ico, icon.png, apple-touch-icon.png (new)
  index.html
  src/configs/       App.routes.ts, App.routes.test.ts
  src/components/layouts/   SideMenu.tsx, SideMenu.test.tsx
  src/views/reviewer-sessions/ReviewerSessionsPage.test.tsx
  README.md
apps/e2e/
  tests/CrawlerFiles.e2e.spec.ts
docs/
  apps/cms-admin/SPEC.md, flows/public-site/SPEC.md, global/DECISIONS.md (D27)
  modules/web/site-header.md, web/crawler-files.md, cms-admin/components.md
CHANGELOG.md, .agent-state/features.md
```

## Major issues
None (no critical or high findings).

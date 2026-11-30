# Header nav bar
Done: 2026-11-30 · Commits: 0bb5a41f..47535763 · Apps / packages: apps/web, docs

## Overview
The web header shows the main sections (Home, Portfolio, Blog, Knowledge, ...) as flat `header.navs` entries the owner stores in cms-admin; the data and query are unchanged. The bar is sticky and `max-w-5xl`, and it marks the current page in the bar and in the mobile drawer (`aria-current="page"` with an underline, a start border in the drawer).

## Sub-features
| Sub-feature | What it does | Tasks |
|---|---|---|
| Spec | PS-12 and Q-HB1..Q-HB4 (entries are content, current-page rule, bar look, mock) | cd1e3d52 |
| Current-page rule | Pure `findActiveNavLink`: longest same-origin path match, `/` only for `/`, never external or query links | HNB-1 |
| Marking in bar and drawer | `NavLink` `isActive`, focus ring, hover transition off under reduced motion, drawer row marking | HNB-2 |
| Sticky wide bar and mock | `sticky top-0 z-40`, `max-w-5xl`, five mock entries, module doc | HNB-3 (5a1668fc) |
| Drawer alignment fix | Every drawer row keeps the border space so the active text no longer shifts | 47535763 |

## Structure
```
apps/web/src/
  utils/                    NavActive.rules.ts, NavActive.rules.test.ts (new)
  components/layouts/       SiteNav.tsx, MobileNavDrawer.tsx, SiteHeader.tsx (+ tests)
  apis/server/graphql/mocks/SiteHeader.mock.ts
docs/
  flows/public-site/SPEC.md (PS-12, Q-HB1..Q-HB4), modules/web/site-header.md
CHANGELOG.md
```

## Major issues
None (no critical or high findings). One UI defect found at the browser check (drawer active row text shifted right) and fixed in 47535763.

Open for the owner: Portfolio, Blog and Knowledge entries are added in cms-admin only when their pages ship (Q-HB1); the mock links to them now and they answer the not-found page.

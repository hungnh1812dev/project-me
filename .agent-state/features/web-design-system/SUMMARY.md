# web-design-system summary

## Overview
Every public web page now uses the site light or dark theme from its first frame (stored choice, else the device setting). The header, a new site footer and floating quick links with back to top are restyled to the design-system look. The footer comes from a new cms-api single type `module-footer`. The CV sheets keep their own look and print stays light; cms-admin is unchanged. The footer's consent settings button moved to the footer bottom line, and the band above the header is gone.

## Sub-features
- Site theme: light and dark tokens in form-commons, theme owner with first-paint script, theme button (WDS-1, WDS-4, WDS-5).
- Shared fonts and decorative icon set (WDS-2, WDS-3).
- Header and nav restyle, centred desktop nav (WDS-6, WDS-7, DR1).
- Site footer: cms-api type, query, shown-link rules, on every page (WDS-8, WDS-9, WDS-10).
- Page scroll owner with Lenis on demand, floating quick links and back to top (WDS-11, WDS-12).
- Seed of the footer and change log entries (WDS-13).
- Consent settings in the footer bottom line (WDS-14).

## Structure
- apps/web/src: site theme, header, footer, floating buttons, scroll owner, consent settings, root layout, tests (46 files)
- apps/cms-api/content: `module-footer` single type, migration 0033, snapshot and GraphQL schema (4 files)
- apps/e2e: consent and theme specs, `module-footer` constants (6 files)
- packages/form-commons: site theme tokens and README (2 files)
- docs: web module docs, public-site and web app docs, ADR 0030 (local, git-ignored), CHANGELOG
- apps/web/package.json and pnpm-lock.yaml: `lenis` 1.3.30 pinned

## Commits
Head: 27c0f587 (base c6f76a50)
- 8a9e116f feat(ui): add site light and dark theme tokens to form-commons
- 736b8f1e feat(web): load the site fonts once for every page
- a9fedaf3 feat(web): add the decorative site icon set
- 55eacff0 feat(web): add the site theme owner with first-paint script and theme button
- 5d79b547 feat(web): paint the chosen site theme before first paint
- d45879b4 feat(web): restyle the site header with brand, theme button and account icon
- 39263be4 feat(web): restyle the nav bar and mobile drawer as design-system pills
- 70cfa8e6 feat(cms-api): add module-footer single type for the site footer
- 4efe1a94 feat(web): add the site footer query, loader and shown-link rules
- 0381c5a3 feat(web): add the site footer to every page
- f11ee3f0 feat(web): add the page scroll owner with lenis loaded on demand
- 1c1f2112 feat(web): add floating quick links and back to top above the consent banner
- 2393d3df feat(root): seed the site footer on the smoke stacks and log the web design system
- 313a1c82 fix(web): take the hidden back to top button out of the floating stack
- 39bb664e fix(web): show the footer links title as a label on cv pages
- 1a16600c fix(web): centre the site header nav on desktop widths
- e89c36bd docs(web): consent settings in the footer and the CV footer title
- 757e938c feat(web): move consent settings to the footer bottom line
- 0a1a3572 test(e2e): cover the consent settings button in the footer
- 27c0f587 test(e2e): cover the site consent layout at phone and desktop widths
- plus fixes and tests: 0d414a62, db26a8d7, 7321db90, 1aa29550, f7d872ab

## Open issues at close
None (major issues). Known low follow-ups are in features.md `## Follow-ups`.

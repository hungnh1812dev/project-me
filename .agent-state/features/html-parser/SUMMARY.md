# Summary - html-parser

## Overview
The web shows HTML only through one `HTMLParser` module. The loaders no longer sanitize, `Richtext` and the old sanitizers are removed, and a lint rule keeps `dangerouslySetInnerHTML` out of every package. No API, route or content change.

## Sub-features
- HP-1: HTMLParser lib module (allowlist over isomorphic-dompurify, hasHtmlText, image-origin provider)
- HP-2: footer, not-found and consent text through HTMLParser
- HP-3: CV page A richtext through HTMLParser
- HP-4: CV page B richtext through HTMLParser
- HP-5: theme boot script as a child of the nonced script
- HP-6: Richtext, the old sanitizers and unused dependencies removed
- HP-7: lint rule abyss/html-rendering in base-config, enabled for every package

## Structure
- apps/web: `src/libs/html-parser/` (new), `src/features/` (cv, not-found, consent, site-footer), `src/views/` (cv, cv-type-b), `src/components/`, `src/app/`
- packages/base-config: lint rule and its tests
- apps/e2e: `affected/` (spec-source files, answers), `tests/` (hostile footer spec)
- docs/modules: web, base-config
- root: `pnpm-lock.yaml`, `scripts/e2e-affected`

## Major issues
None. Resolved records: none (`resolved/` empty).

Commits: head acb1d6e4 (base 8792aa54). Commits: 62de0a9f, ef2fa509, c41dbef0, 89b613c0, e694a5fc, ce68f318, 48010d8a, ac99c730, ea57880d, acb1d6e4.

Known follow-ups (see features.md): test map and spec-source check still show html-parser files as new until a coverage run (dropped by the user); served HTML and flash-free theme verified only through tier 2 of the checkpoint; the CV BFF read returns stored richtext unsanitized to the owner.

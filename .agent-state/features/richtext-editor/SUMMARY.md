# Summary - richtext-editor

## Overview
The richtext editor in cms-admin gained a link dialog that opens links in a new tab, an Insert media menu (upload, library or external https image), and image galleries. Galleries are kept on save, shown in the editor and on the web through HTMLParser `parserOptions`, and their code loads only on pages that show one.

## Sub-features
- Link dialog with new-tab links (cms-api, web, form-commons).
- External https images on write and render, with the CSP `img-src https:` in web and cms-admin (decision D38).
- Insert media menu, with upload and library sources following the media rights.
- Image galleries: 2 images in two columns, 3 or more as a main image with a slider (ab-slider `ImageGallery`, thumbnail strip 96 px high).
- Galleries in the editor and on the web (`parserOptions`), kept by the sanitizers (max 20 images).
- Unpublish in the collection list row menu takes the destructive tone (CE-22).

## Structure
- apps/cms-api: richtext sanitizer and content-engine constants.
- apps/web: HTMLParser, CSP, lazy gallery loading.
- apps/cms-admin: richtext field, gallery dialog, media picker, vendor chunking.
- packages/form-commons: richtext input, link and image dialogs, gallery node.
- packages/ab-slider: ImageGallery component and playground.
- apps/e2e: gallery, reviewer, image access and toolbar specs; test map.
- docs: richtext flow spec, module docs, CHANGELOG line.

## Commits
- Base: c4d369c9. Head: 2fdb81fb. 52 commits (126 files changed).

## Resolved issues
| Problem | Impact | Root cause | Fix applied |
|---|---|---|---|
| `sanitizeRichtext('<div class="x">a</div><p>old</p>')` returned `a<p>old</unwrapped>`. | A legacy richtext body with a plain div was stored with a wrong closing tag, and disagreed with the web sanitizer. | A div mapped to the disallowed fake tag `unwrapped` makes sanitize-html emit that fake name as the closing tag of the next block. | A plain div stays a bare `div` in the first pass and `rebuildGalleries` unwraps it; two specs added. |

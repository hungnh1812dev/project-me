---
flow: richtext
summary: The richtext editor of cms-admin (link popup with open in a new tab, an insert-media menu with upload, library and external image link, image galleries of 2 or more library images), the stored HTML of links, external images and galleries, sanitizing it on write and on render, and showing galleries in the editor and in every HTMLParser of the web (two columns for 2 images, a main image over a thumbnail slider for 3 or more)
---

# Richtext: spec

Part of the [project spec](../../../SPEC.md). Flow `richtext`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Behaviour

An editor writes a richtext field in the cms-admin document form (the Tiptap input of form-commons). A link is added or changed in a popup with its address and an "Open in a new tab" option, in place of the browser prompt. Images come in through one "Insert media" menu: upload a new image, pick one from the library, or give the address of an external image. A gallery of 2 or more library images is inserted as one block and shown, in the editor and on the site, as two columns (2 images) or as a large image over a thumbnail slider (3 or more). cms-api sanitizes the stored HTML on write and the web's `HTMLParser` sanitizes it again and renders it, galleries included (D13, D34, D38).

Source request (user 2026-12-27, verbatim): "Update: cms-admin - richtexteditor - thêm popup nhúng link, có option open blank - hiện tại đang dùng alert popup - insert media: chuyển thành dropdown với 3 options: + new media: upload và sử dụng + library: chọn hình có sẵn + external link - thêm image galery: cho phép chọn từ hình trở lên + 2 column với 2 hình + từ 3 hình trở lên dùng abslider, 1 hình lớn, và slider nhỏ hơn ở dưới, select slide sẽ hiện hình lớn ở trên, slider có 2 button navigation ở 2 bên và aligh height center, active slider mới hiện navigation. dùng HTMLParser để parse và có options trên properies để custom options cho html react parser parse option để handle image galery".

User answers (2026-12-27): a gallery needs at least 2 images (Q-RTE3); 2 images show as two columns, 3 or more as one full-width image over a slider that does not loop, is centred, and moves only when its thumbnails are wider than it (the existing AbSlider, Q-RTE4); the slider is 32 px high (Q-RTE2); a gallery shows in the cms-admin editor and in every `HTMLParser` of the web, with the parser options set through a prop (Q-RTE5).

## Requirements

D13, D34 and D38 (Decisions below). New requirements of this flow go here with ids `RT-<n>`. Values: [canonical-values.md](../../global/reference/canonical-values.md) row "Richtext".

### Links (RT-1, RT-2)

- **RT-1 Link popup.** The toolbar's link button (and nothing else) opens a small dialog in place of `window.prompt`:
  - *Fields.* "Address" (text, required, prefilled with the link at the cursor); "Text" only when nothing is selected and the cursor is not in a link (the inserted link text; left empty, the address is the text); "Open in a new tab" (checkbox, checked when the link at the cursor has `target="_blank"`).
  - *Address check, as the editor types.* Trimmed. `http://`, `https://`, `mailto:` and `tel:` are taken as written. No scheme and no space (for example `example.com/page`): `https://` is put in front, and a hint under the field shows the full address that will be saved. Any other scheme (`javascript:`, `data:`, `ftp:`), a protocol-relative `//host`, an address with a space and no scheme, or one longer than the link cap: an inline error naming the accepted forms, and Apply is disabled.
  - *Actions.* Apply (primary) sets or replaces the link over the selection (or the whole link at the cursor); "Remove link" (destructive, shown only when the cursor is in a link) removes it; Cancel changes nothing. Enter applies, Esc cancels; on close, focus and the selection go back to the editor. The separate unlink button stays.
  - *Owner.* form-commons `richtext-input`; all text from `RichtextLabels` (new keys, additive; `linkPrompt` goes with the prompt and cms-admin, its only caller, moves in the same change).
- **RT-2 Stored link.** A link is stored as `<a href="...">`, or with the option on as `<a href="..." target="_blank" rel="noopener noreferrer">`. Both sanitizers keep `target` only when it is `_blank` and then always set `rel="noopener noreferrer"`; any other `target` value is dropped, with its `rel`. Stored links without `target` are unchanged.

### Insert media (RT-3, RT-4)

- **RT-3 Insert media menu.** The toolbar's image button becomes an "Insert media" menu button with three items, in this order:
  1. "Upload new image": the upload dialog for one image (image types only, as today); when the upload ends, the image is inserted at the cursor. Shown only when the editor may create media (`media: create`).
  2. "Choose from library": the media picker, images only; the chosen image is inserted at the cursor. Shown only when the editor may read media (`media: read`).
  3. "External image link": the external image dialog (RT-4). Shown whenever the image tool is on; it reaches no media route, so it needs no media right.
  - The chooser step of today's image insert dialog goes; the menu replaces it. A library or uploaded image is stored as today (`<img src alt data-media-id>`, D13). The menu uses the toolbar's menu control (keyboard: Enter or Space opens it, arrow keys move, Esc closes and focuses the button).
- **RT-4 External image.**
  - *Dialog (form-commons).* "Image address" (required) and "Alt text" (optional, up to the media alt text cap). The address must be an absolute `https://` URL with a host, no user name or password, at most the link cap long; anything else shows an inline error and Insert is disabled. A preview of the image shows under the fields once the address is valid; when the preview fails to load, a warning says so and Insert stays enabled (the host may still serve it to the site).
  - *Stored.* `<img src="https://..." alt="...">` with no `data-media-id`. It is not a library file: it is not a media reference (deleting a library file never looks at it), and cms-api never requests the URL (no server fetch).
  - *Sanitizing.* Both sanitizers keep an `img` without `data-media-id` only when its `src` passes the rule above (`https:`, absolute, no credentials, within the cap); an `img` with `data-media-id` keeps today's library rule (storage origin, UUID; media MU-15). Everything else about an `img` is dropped as today.
  - *Where it shows.* The cms-admin editor and the web load it from its own host: `img-src` of both CSPs allows `https:` (D38, Q-RTE1). A reviewer gets the placeholder in its `src`, like every richtext image (reviewer RV-12; already true for every `img`).

### Image gallery (RT-5..RT-9)

- **RT-5 Insert and edit a gallery.**
  - A toolbar button "Image gallery" (new tool `gallery`, next to "Insert media") opens the gallery dialog of cms-admin; shown only when the editor may read media.
  - *Gallery dialog (cms-admin media).* The library grid, images only, with search, filters and paging as the picker, where each card toggles its selection (a check and its position number in the selection); a counter "n selected" with the limits (at least 2, at most the gallery cap); "Upload new images" (only with `media: create`) uploads one or more images and adds them, in upload order, to the end of the selection. Insert is enabled from 2 to the cap; picking one more than the cap is refused with a message. The gallery's order is the selection order (to move an image, unselect and select it again).
  - *In the editor.* The gallery is one block at the top level of the text (never inside a list, a quote or a paragraph; inserted there, it lands after that block). Selected (click or arrow keys), it shows "Edit gallery" and "Remove gallery"; Edit opens the dialog with its images selected in their order, and Save replaces the gallery; Remove, Backspace or Delete removes it as one block. Undo and redo treat each as one step.
  - Pasted HTML with a gallery keeps it while the `gallery` tool is on; a field whose `tools` leave it out drops it (like any tool's content, form-commons forms "tools").
- **RT-6 Stored gallery.** `<div data-gallery=""><img src="..." alt="..." data-media-id="..."> ...</div>`: one `div` with an empty `data-gallery` holding only library images, in gallery order.
  - Both sanitizers keep a `div` only with `data-gallery` (its value made empty), keep inside it only `img` elements that pass the library image rule (no external image, no text, no other tag, no nested gallery), keep its first images up to the gallery cap and drop the rest, and drop a gallery left with no image. A `div` without `data-gallery` is removed and its content kept.
  - Gallery images are media references like any richtext image: a referenced file cannot be deleted, the stored `src` follows the file's current URL, and a deleted or non-image file's `img` is removed on read (media flow, unchanged). A gallery can so be left with one image; it is then shown as that one image (RT-7).
- **RT-7 Gallery layout (`ImageGallery`).** One React component, `ImageGallery` of the ab-slider package (D38), shows a gallery from its list of images (`src`, `alt`):
  - *1 image:* the image alone, as a plain richtext image. *None:* nothing.
  - *2 images:* two columns of equal width, the theme gap between them, each image filling its cell (`object-fit: cover`) at one shared aspect ratio so both cells are the same height; two columns at every width from 375 px up.
  - *3 or more:* the selected image full width on top (one fixed aspect ratio box, `object-fit: contain` on the muted surface, so no part is cut off; its `alt` from the stored image); under it the thumbnail strip, an `AbSlider` in bounded mode (`loop` off), `align: "center"`, `fillMarginPx` 0, so it is active exactly when the thumbnails together are wider than the strip (AS-7). Each thumbnail is a button of the thumbnail height (Q-RTE2) and one fixed aspect ratio (AS-6); the selected one has the primary ring and full opacity, the others are dimmed.
  - *Navigation buttons.* A previous button on the left and a next button on the right of the strip, centred on its height; shown only while the strip is active (AS-7, re-checked on resize, AS-8); disabled on the first and the last image. Buttons follow AS-35 (one `<button type="button">` each, with a label).
  - *One selection.* The main image, the selected thumbnail and the strip position follow one selected index: a click or Enter or Space on a thumbnail, the navigation buttons, and a drag, swipe, wheel or arrow-key move of an active strip (AS-12..AS-14) all change it; the strip brings the selected thumbnail to its centre; the first image is selected at the start. Reduced motion per AS-15.
  - *Accessibility.* The gallery is a group named by its label ("Image gallery"); each thumbnail's name is "Show image <n> of <count>" and the selected one has `aria-current="true"`; the buttons are "Previous image" and "Next image". Texts come through `labels` with their defaults in the ab-slider label defaults (AS-36); the apps pass their own copy.
  - *Server render and print.* Rendered on the server it gives the same markup as the first browser render (no hydration warning; AS-3); the slider starts after mount. In print, only the selected image shows (no strip, no buttons).
  - *Look.* Colours, radii, gap and the thumbnail height through CSS custom properties whose fallbacks are form-commons tokens (AS-37, D23), so web and cms-admin theme it alike, light and dark.
- **RT-8 Gallery in the editor.** In the cms-admin editor a gallery block shows `ImageGallery` with its images (the same layout as on the site), framed as one block, with the RT-5 actions when selected. form-commons does not depend on ab-slider (D38): `RichtextInput` takes an optional renderer for gallery blocks (additive prop) and cms-admin passes `ImageGallery`; without one the block shows its images as a simple row of thumbnails with the same actions. `RichtextView` (read-only) shows a gallery the same way when the `gallery` tool is in its `tools`.
- **RT-9 `HTMLParser` parser options.** WEB-15's `HTMLParser` gains an optional prop `parserOptions` (additive): the `html-react-parser` options, typed by a type the `html-parser` module exports, so no caller imports `html-react-parser` (D34).
  - *Default.* With or without the prop, `HTMLParser` turns each sanitized `div[data-gallery]` into `ImageGallery` with its images and the web's gallery texts (RT-7); every other node is parsed as today.
  - *Custom.* A caller's `replace` runs first on each node; where it returns nothing the default applies, so a caller can change how a gallery (or any node) renders without losing the default for the rest. The caller's other option keys win over the defaults. Options act on the sanitized result only; they never see or bring back what sanitizing removed.
  - *Server and client.* `HTMLParser` is a client component, so only a client component passes `parserOptions` (functions do not cross from a server component); a server component that needs custom options wraps `HTMLParser` in a client component of its own. Every consumer today (CV pages A and B, footer, not-found, consent) shows galleries through the default, with no change at the call site.
  - The web adds `@abyss/ab-slider` and `gsap` as its own dependencies (AS-2) and loads `@abyss/ab-slider/styles.css` once; cms-admin does the same for RT-8.

### Copy and inventory (RT-10)

- **RT-10** Every new text (link popup, insert media menu, external image dialog, gallery dialog and gallery actions, gallery labels) is in the cms-admin locale files and, for the web's gallery labels, in the web's site control texts; none is in form-commons or ab-slider beyond the AS-36 defaults. The new inputs (link address, link text, open in a new tab, external image address and alt text, gallery selection) are added to [input-inventory.md](../../global/reference/input-inventory.md) with their caps and sinks (D28 point 6).

## Acceptance

Global success criteria of this flow ([ACCEPTANCE.md](../../global/ACCEPTANCE.md)): 14.

1. Tier 1 (form-commons): the link button opens the dialog, never `window.prompt`; Apply with `https://a.example/x` and "Open in a new tab" stores `<a href="https://a.example/x" target="_blank" rel="noopener noreferrer">`; `example.com/x` is saved as `https://example.com/x`; `javascript:alert(1)`, `data:text/html,x`, `//evil.example` and an over-cap address keep Apply disabled with the error; editing a link prefills its address and option; "Remove link" removes it; Esc changes nothing.
2. Tier 1 (cms-api and web sanitizers, same cases on both): `target="_top"` is dropped with its `rel`; `target="_blank"` gets `rel="noopener noreferrer"` whatever `rel` came in; an `img` without `data-media-id` is kept on `https://cdn.example/a.png` and dropped on `http://`, `data:`, `javascript:`, `//host/a.png`, `https://user:pw@host/a.png` and an over-cap URL; a library `img` keeps today's rule; `<div data-gallery="x">` with 3 library images, an external image, text and a `script` keeps the `div` (empty `data-gallery`) and the 3 library images only; a gallery over the cap keeps its first images up to the cap; a gallery with no valid image is dropped; a `div` without `data-gallery` is unwrapped and its text kept.
3. Tier 1 (form-commons): the "Insert media" menu lists the items the host offers in RT-3 order (external always; upload and library by the host's sources) and runs each; the external image dialog refuses the same addresses as case 2 and inserts `<img src alt>` with no `data-media-id`; the gallery block parses and serializes the RT-6 format unchanged, is refused inside a list or quote, and is removed and restored as one undo step; a field without the `gallery` tool drops a pasted gallery.
4. Tier 1 (cms-admin): a session with `media: read` and no `media: create` sees "Choose from library" and "External image link" only, and no "Upload new images" in the gallery dialog; with neither right, the menu shows "External image link" only and there is no gallery button; the gallery dialog enables Insert only from 2 to the cap, refuses one more, keeps the selection order and appends uploads in upload order.
5. Tier 1 (ab-slider `ImageGallery`): 1, 2 and 5 images give the plain image, the two columns and the main image with the strip; with 5 thumbnails narrower than the strip, the navigation buttons are absent and the strip is inactive; with 20 thumbnails wider than it, both show, previous is disabled on the first image and next on the last; clicking thumbnail 4 shows image 4 on top with `aria-current` on it; the labels and the `alt` texts are as RT-7; the server markup equals the first browser render.
6. Tier 1 (web `HTMLParser`): a gallery in `content` renders `ImageGallery`; a `parserOptions.replace` that handles `img` changes images and leaves the gallery default in place; one that handles the gallery `div` replaces the default; a gallery whose images all fail the image origin rule renders nothing; one left with one image renders a plain image.
7. Tier 2 (dev stack, browser): in a document's richtext field, add a link with "Open in a new tab", an uploaded image, a library image, an external image and a gallery of 2 and one of 5 library images; save and reopen: all are unchanged and the editor shows both galleries in their layouts; a CV page that holds the same field shows them on the web the same way, the 5-image strip moves and shows its buttons only at a width where the thumbnails overflow, the new-tab link opens a new tab, and the console has no hydration or CSP error.
8. Tier 2: a library file used only in a gallery cannot be deleted (media "in use" answer); a reviewer reading that document gets the placeholder `src` on gallery and external images.
9. Tier 3 (full stack): the web page CSP and the cms-admin CSP allow `https:` in `img-src` and are otherwise unchanged; the external image loads on both; no other directive changes.

## Decisions

**D38 Richtext links, external images and galleries (added 2026-12-27, user request; RT-1..RT-10; amends D13 (the allowlist on both sides) and D17 (`img-src` of the web and cms-admin CSPs)).** Source request and user answers: Behaviour above. Planner decisions (2026-12-27):

1. *Stored format.* A gallery is `<div data-gallery="">` with library `img` children only: plain HTML that survives both sanitizers with one new tag rule, keeps media references and URL rewriting working with no change (they scan `img[data-media-id]`), and reads as images in any renderer that does not know galleries. The layout is chosen from the image count when shown, never stored.
2. *External image.* An `https:` URL and alt text, stored as an `img` without `data-media-id`; that missing attribute is what tells it from a library image. No import into the library and no server fetch (no SSRF surface). The CSPs allow `https:` for images (Q-RTE1).
3. *New tab.* `target` is either absent or `_blank`, and `_blank` always comes with `rel="noopener noreferrer"`, set by the editor and forced again by both sanitizers.
4. *Address check.* Link schemes stay the D13 list (`http`, `https`, `mailto`, `tel`); a scheme-less address gets `https://`; the link cap bounds every stored URL.
5. *Gallery owner and dependency direction.* `ImageGallery` lives in ab-slider, in a new `gallery` module that uses `react` and `engine` and is exported from the `./react` entry (ab-slider RULES "Must" 1). ab-slider already depends on form-commons (tokens, dev), so form-commons does not depend on ab-slider: the editor gets the gallery through a renderer prop from cms-admin. The web and cms-admin depend on ab-slider and `gsap` themselves (AS-2); no new library.
6. *One renderer on the web.* Galleries reach the web page only through `HTMLParser` (D34): the default gallery handling sits in the `html-parser` module's default parser options, and the `parserOptions` prop lets a caller add or override node handling over the sanitized result.

Ownership: form-commons `forms` (`richtext-input`: link dialog, insert media menu, external image dialog, gallery block and its renderer prop, labels); cms-admin `features/media` (upload and library sources, the gallery dialog, the picker's multi-select mode) and `features/content` (`RichtextField` wiring, passing `ImageGallery`); cms-api `content-engine` (`RichtextSanitizer`); web `lib/html-parser` (render allowlist, `parserOptions`, default gallery handling) and the web CSP; cms-admin nginx CSP; ab-slider `gallery` (`ImageGallery`). Key names: tool `gallery`, attribute `data-gallery`, component `ImageGallery`, prop `parserOptions`, type `HTMLParserOptions`. Extension: a new embed (a video, say) is one tag rule in both sanitizers, one entry in `HTMLParser`'s default options, one Tiptap node and one toolbar entry; a new image source is one item in the insert media menu plus its host handler.

## Out of scope

Reordering gallery images by drag, captions, a lightbox or full-screen view, autoplay or loop in the gallery, external images in a gallery, galleries of videos or other files, importing an external image into the library, link titles, `nofollow`, an HTML renderer for cms-admin outside the editor (D34 "Kept out of scope"), and the reviewer note editor (reviewer RV-2 keeps its tools).

## Open questions

- **Q-RTE1 External images and the CSP (D38 point 2).** To show an external image, the web and cms-admin CSPs must let images load from other hosts. Recommended: allow `https:` in `img-src` of both (any HTTPS host; a visitor's browser then contacts the image host, which sees the visitor's IP and the site origin but not the page path, `Referrer-Policy: strict-origin-when-cross-origin`). Other choice: a deploy-time list of allowed image hosts (one env key per app and the same list in cms-api's sanitizer); tighter, but each new host needs a deploy change. The spec is written with the recommended answer.
- **Q-RTE2 Thumbnail height.** The user wrote "slider height: 32px"; AbSlider has no height of its own, so it is taken as the thumbnail strip height, 32 px (a CSS custom property, so a later change is one value). Recommended: keep 32 px as written; if 128 px (Tailwind `h-32`) was meant, say so.

## Answered questions

- **Q-RTE3 Gallery minimum.** At least 2 images; 1 image stays a plain image (user 2026-12-27).
- **Q-RTE4 Slider.** The repo's AbSlider, no new dependency; bounded, centred, active only when the thumbnails overflow (user 2026-12-27).
- **Q-RTE5 Where a gallery shows.** The cms-admin editor and every `HTMLParser` consumer of the web, with parser options set through a prop (user 2026-12-27).

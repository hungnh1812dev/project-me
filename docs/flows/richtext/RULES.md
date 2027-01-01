# Richtext: rules

Part of the [project spec](../../../SPEC.md). Flow `richtext`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

Rules of this flow only. Rules it shares with other flows are in the files under "Also follows"; read them too. A decision id (`D..`) is indexed in [DECISIONS.md](../../global/DECISIONS.md).

## Must

1. Change the cms-api write allowlist (`RichtextSanitizer`) and the web render allowlist (`HTMLParser`) together, with the same test cases on both sides (D13, D38; acceptance case 2).
2. Keep `target` only as `_blank`, and always with `rel="noopener noreferrer"`, in the editor output and in both sanitizers (RT-2, D38 point 3).
3. Accept a link address only with the D13 schemes (`http`, `https`, `mailto`, `tel`) or none (then `https://` is added), refuse protocol-relative addresses, and bound every stored URL by the link cap, in the editor dialogs and in both sanitizers (RT-1, RT-4). Not implemented for a library image's `src`, which the sanitizers bound by origin only.
4. Accept an external image only as an absolute `https:` URL with no credentials and no `data-media-id`; a library image keeps its origin and UUID rule (RT-4, media MU-15).
5. Keep a gallery to `div[data-gallery]` with library `img` children only, at most the gallery cap, and show it with fewer than 2 images as a plain image or nothing (RT-6, RT-7).
6. Show a gallery on the web only through `HTMLParser`, and type `parserOptions` with the `html-parser` module's own exported type (D34, RT-9).
7. Take every text through labels: cms-admin locale files, the web's site control texts, and the AS-36 defaults in ab-slider (RT-10).

## Must never

1. Request an external image URL from cms-api or the web server (no server fetch, D38 point 2).
2. Make form-commons depend on ab-slider; the editor gets `ImageGallery` through the renderer prop (D38 point 5).
3. Let `parserOptions` see or bring back markup that sanitizing removed; options act on the sanitized result only (RT-9).

## Also follows

- [global/RULES.md](../../global/RULES.md): richtext (D13), showing text (D34), form inputs (form-commons), untrusted input (D28), design tokens and themes (D23), naming, constants and literals.
- [apps/cms-admin/RULES.md](../../apps/cms-admin/RULES.md): CSP (D17), look and tokens, buttons and action placement, feedback.
- [apps/web/RULES.md](../../apps/web/RULES.md): CSP (D17), layers.
- [apps/cms-api/RULES.md](../../apps/cms-api/RULES.md): module directions and layers, code style.
- [flows/ab-slider/RULES.md](../ab-slider/RULES.md): every rule, for the `gallery` module.
- [flows/media/RULES.md](../media/RULES.md): media references and rights (RT-3, RT-5, RT-6).

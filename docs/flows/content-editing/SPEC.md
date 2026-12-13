---
flow: content-editing
replaces: D11, D16
summary: List, create and edit documents with version conflicts and merge, publish and unpublish, bulk actions, presence
---

# Content editing: spec

Part of the [project spec](../../../SPEC.md). Flow `content-editing`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

## Behaviour

Editors list a collection (filter, sort, page), create and edit documents in the dynamic form, save drafts with a version check (a stale version gets `409` with a masked diff and the merge dialog), publish and unpublish, run bulk actions on collections, and see who else is editing (presence). Every read and write goes through the field-level rules (D3, D4). Single types open their one document directly.

Endpoints: [api-contract.md](../../global/reference/api-contract.md) rows "Documents", "Bulk", "Presence". Values (bulk limits, presence timing): [canonical-values.md](../../global/reference/canonical-values.md).

## Requirements

D3, D4, D11, D13, D16 and the document rows of the API contract. New requirements of this flow go here with ids `CE-<n>`.

### Field labels, inputs and widths in the form (feature `cv-page-schema`, ADR 0019, user 2026-11-05)

The schema side is CM-1..CM-10 in [content-modeling](../content-modeling/SPEC.md).

- **CE-1 Labels.** A field's label in the cms-admin form (fields and component groups) is its `displayName` when the schema sets one, else made from its `name`: split before each capital letter, capitalise each word, join with one space (`skills` -> `Skills`, `techStack` -> `Tech Stack`, `isMain` -> `Is Main`). One function makes every label. Field keys in the form values stay the API `name`.
- **CE-2 Inputs.** A `text` field is a single-line input; a `string` field is a multi-line text area (CM-1). `integer`, `biginteger`, `decimal`, `float` and `double` fields are number inputs, an `integer` with `unsigned` takes no value below 0, and a `biginteger` value goes to the API as a digit string, never through a JS number; a `time` field is a time picker (`HH:MM`); an `enumeration` field is a select of its `options` in their order, plus an empty choice when the field is not required; a stored value no longer in `options` is shown as it is, marked as not allowed, until another is picked ([content-schema.md](../../modules/content-schema.md) "Type-specific keys"; Q-SBF4, Q-SBF9 in [schema-builder](../schema-builder/SPEC.md)). A `json` field is the JSON code editor of CE-4.
- **CE-3 Widths.** Each field level of the form is a 6-column grid: `width` `1/3` spans 2 columns, `1/2` spans 3, `full` spans 6, and fields wrap to the next row on their own. The form uses the resolved `width` from `GET /content-types` and applies no default of its own. Below the `sm` breakpoint every field takes the full row. A component group always takes the full row.
- **CE-4 JSON input with two editors (changed user 2026-12-08, Q-JCM2).** JSON text is edited in one shared input of form-commons, the JSON input, which shows one of two editors, chosen by its caller: the **text editor** (the dark code text area of today, with line numbers; the default when a caller picks none) or the **code editor** (CodeMirror 6, JSON only). Both keep the rules below; only the code editor adds the extras marked "code editor". Which screen uses which editor (Q-JCM3): the document editor's `json` fields (CE-2) keep the text editor; bulk create and the schema builder's import paste box (SB-3) use the code editor. A later screen picks its editor in its own code; no schema key or setting picks it.
  - **Look.** A monospace editor on a dark code surface (theme tokens, Q-SBF6) with line numbers; lines do not wrap (the area scrolls sideways). Code editor: JSON syntax colours, bracket matching and closing, auto-indent and code folding; text and syntax colours meet WCAG AA contrast on the surface. Its height follows CE-8.
  - **Value.** The form value stays the raw text, and blank means "no value". The editor always shows the current value, also after a reset, a refetch or a version-conflict merge, and when the form does not accept an edit. Text is never reformatted on its own.
  - **Errors.** The field's message for text that is not JSON and the point where it is checked (blur, submit) are the same in both editors. Code editor: it also marks the place where parsing fails, in the editor.
  - **Access.** The field label names the editor and a click on it focuses the editor; the description and error are announced with it; Tab and Shift+Tab leave the editor; a disabled or read-only field cannot be edited and looks so.
  - **Delivery (code editor).** The CodeMirror packages are npm dependencies of form-commons, bundled with the app; nothing is loaded from another origin (no CDN, font or stylesheet link). The code editor is loaded only when a code editor is shown, never in the main bundle, so a screen with only text editors loads none of it. It runs under the cms-admin Content Security Policy unchanged (no new source in any directive, no `unsafe-inline` or `unsafe-eval`): the styles CodeMirror adds carry the page's CSP nonce, the same one richtext uses (D13 setup), in Chromium, Firefox and WebKit. A CSP violation in the browser console while the editor is shown counts as a failure.

### Default values in the form (feature `schema-builder-fields` phase 2, user 2026-11-18, Q-TID4)

- **CE-5 Defaults.** A new document's form starts with each field's `default` from `GET /content-types` (CM-11 in [content-modeling](../content-modeling/SPEC.md)), at the root and in each component entry the form starts with; a component entry the editor adds starts with its fields' defaults. A field without a default starts empty, as today. Opening a stored document never fills a default into an empty field, and a default is a starting value only: the editor may clear or change it before saving (a cleared `required` field is refused as usual). The API stores what it is sent and applies no default (Q-TID4).

### Collapsible items of repeatable components (feature `component-item-collapse`, user 2026-11-26)

- **CE-6 Collapsed items.** Each item of a repeatable component in the cms-admin document form (at every nesting level, create and edit pages) can be collapsed and expanded from its header; a collapsed item shows only its header, the header keeps the item's remove and move controls. Opening the create or edit page shows every item of every repeatable component collapsed, the items the form starts with included (CE-5). An item the editor adds opens expanded. The open or closed state lives in the page only: it follows its item when the item moves, stays through a save, a version-conflict merge and a refetch on the same page, and is not stored; reopening or reloading the page collapses every item again. When a save is refused for a field inside a collapsed item, that item (and each collapsed item that holds it) opens, so the error shows; cms-admin finds it from the refused input path the API sends with its `DOCUMENT_INVALID` answer (`details.path`, [api-contract.md](../../global/reference/api-contract.md)), never from the message text. When the form itself refuses a value before sending (a number or JSON value it cannot read), nothing is sent: every collapsed item that holds a refused field, at any level, opens, and focus moves to the first refused field in page order, whose error shows next to it, as for a refused field outside any item. Values in a collapsed item stay in the form and are saved as usual. A non-repeatable component is not collapsible (unchanged). The toggle is a button with `aria-expanded` and the item body's id in `aria-controls`, usable by keyboard.
- **CE-7 Item header.** The header text of an item is `{position}: {title}` with `position` its 1-based place in the list, where `{title}` is the item's `titleField` value (CM-14 in [content-modeling](../content-modeling/SPEC.md)) followed by ` - {subtitle value}` when `subtitleField` is set and its value is not empty. A value is shown as its one-line text (the first line of a `string`, the stored text of the others), trimmed; a long header is cut with an ellipsis on one line and its full text is the accessible name of the toggle. It follows the form values as the editor types. A value that is empty, absent, masked for the actor (`MASKED_VALUE`, D3) or one the form cannot read (letters in a number field) counts as empty, so a masked value never appears in a header. When the title value is empty, the subtitle value (if any) stands alone after `{position}: `; when both are empty or the component sets no `titleField`, the header is today's item title (`{label} {position}`, e.g. `Experiences 2`). All header text is cms-admin copy.

### Editor height between a minimum and a maximum (user 2026-12-08)

- **CE-8 Growing editors.** The JSON input (CE-4, both editors) and the richtext input are as tall as their content, never shorter than their minimum height and never taller than their maximum; past the maximum the content scrolls inside the editor (the richtext toolbar stays in view at the top). The height follows the content while the user types, pastes, deletes and when the form value is reset or refetched, with no jump of the page above the editor. They have no drag handle: the content sets the height (Q-JCM4).
  - **Limits.** Each input has a default minimum and maximum height from theme tokens (JSON input min `6rem`, max `24rem`; richtext input min `8rem`, max `32rem`; Q-JCM4). A caller changes them with Tailwind `min-h-*` / `max-h-*` classes in the input's `className`, merged over the defaults by the class rule of [global RULES.md](../../global/RULES.md) "Form inputs"; a line count (`rows`) no longer sets the JSON input's height. The callers of today move from `rows` to these classes and keep about the same starting height.
  - **Browsers.** The same in Chromium, Firefox and WebKit; where a browser cannot size a text area to its content by CSS alone, the input measures it.

### Masked fields in the form (feature `reviewer-console`, user 2026-12-12, CRVC-D-13)

- **CE-9 Locked masked state.** Every path the document answer lists in `_maskedFields` (D3) shows in the document form as a locked field; it is never left out and never an editable input. A locked field shows its label (CE-1), a lock icon, the fixed cms-admin text `Protected (***)` in place of the value (never the API's mask value) and the hint that the caller's role cannot read or change it; it is read-only but focusable, so a screen reader reads the label, the text and the hint. Where `GET /content-types/:slug` describes the path (an actor allowed `roles:update`), the locked field keeps its place, width and `displayName`. Where it does not (a reader whose role cannot read the field; the type view lists only readable paths, [access-control.md](../../modules/access-control.md) "Content types API"), the locked field is placed after the other fields of its level, in `_maskedFields` order, at full width, with the label made from its name (CE-1); a masked path inside a component shows in each item of that component; a path whose parent component is itself masked or hidden shows only through its parent. A locked field is never sent on a save (D4) and never appears in an item header (CE-7). The create page has no document answer and shows no locked field. It holds for every caller, reviewers (RV-13) included.

## Acceptance

Global success criteria of this flow ([ACCEPTANCE.md](../../global/ACCEPTANCE.md)): 4, 5, 12, 14.

## Decisions

**D11 Draft/publish integrity.** Partial unique indexes allow at most one draft and one published row per `document_id`. Publish takes the draft's `expectedVersion`. Components carry a stable `component_uid` (UUID) for diff/merge matching.

**D16 Presence.** Needs `update` on the document. Returns only `{ accountId, displayName, state, lastSeenAt }`. In-memory store (single replica, documented).

Q10 (offset pagination) is global: [DECISIONS.md](../../global/DECISIONS.md).

## Out of scope

In the JSON input (CE-4): other languages, a field type or schema key that picks a language or an editor, a switch for the user to change editor, a Format button, completion or validation from a JSON schema (Q-JCM1, Q-JCM2). A drag handle or a remembered height for the growing editors (CE-8).

Reviewer write sandbox ([out of scope](../../../SPEC.md)).

An "expand all" or "collapse all" control, collapse state kept across reloads or per user, collapsing a non-repeatable component, and an item title made from a field of a nested component or from more than two fields (CE-6, CE-7, CM-14).

## Open questions

None.

## Answered questions

- **Q-JCM1 Editor languages.** CodeMirror, for JSON only (user 2026-12-04).
- **Q-JCM2 Text area or CodeMirror.** Both: the text area stays the default editor and CodeMirror is the other option of the same input (user 2026-12-08); replaces the 2026-12-04 "CodeMirror replaces the code text area".
- **Q-JCM3 Which screens use the code editor.** Bulk create and the schema builder's import paste box only; the document editor's `json` fields keep the text editor (user 2026-12-08).
- **Q-JCM4 Height limits and resize.** JSON input min 6rem, max 24rem; richtext input min 8rem, max 32rem; no drag handle (user 2026-12-08).

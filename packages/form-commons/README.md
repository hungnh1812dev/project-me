# @abyss/form-commons

Shared UI kit for `cms-admin` and `web`: shadcn/ui primitives, form building
blocks for react-hook-form, and the design tokens. Consumers import from
`dist/` only (run `pnpm --filter @abyss/form-commons build`, or let Turborepo
build it first through `^build`).

## Exports

| Import                                                                                        | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@abyss/form-commons`                                                                         | `Avatar`, `initialsOf`, `Button`, `buttonVariants`, `IconButton`, `Card`, `cardVariants`, `CONTROL_FOCUS_CLASSES`, `CONTROL_FOCUS_RING_ONLY_CLASSES`, `CONTROL_FOCUS_WITHIN_CLASSES`, `Tooltip`, `TooltipContent`, `TooltipTrigger`, `TOOLTIP_DELAY_MS`, `Popover`, `PopoverContent`, `PopoverTrigger`, `DropdownMenu`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuLabel`, `DropdownMenuSeparator`, `DropdownMenuTrigger`, `Input`, `Label`, `Field`, `FormAlert`, `TextInput`, `SelectInput`, `CheckboxInput`, `Checkbox`, `TextAreaInput`, `NumberInput`, `SwitchInput`, `DatePicker`, `DateTimePicker`, `TimePicker`, `JsonInput`, `isValidJsonText`, `RichtextInput`, `RichtextView`, `richtextExtensions`, `normalizeRichtextHtml`, `RichtextTool`, `MediaInput`, `MediaPreview`, `MediaDetails`, `FileName`, `formatFileSize`, `SheetSkeleton`, `SortableSheet`, `TablePagination`, `BulkActionBar`, `Textarea`, `CodeTextarea`, `JsonCodeEditor`, `Radio`, `Switch`, `NativeSelect`, `Dialog`, `DialogClose`, `DialogContent`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogOverlay`, `DialogTitle`, `DialogTrigger`, `ToastProvider`, `TOAST_TOP_VARIABLE`, `useToast`, `FIELD_ID_SUFFIX`, `CSP_NONCE_META_NAME`, `configureTurnstile`, `resetTurnstile`, `useTurnstile`, `TurnstileSlot`, `HUMAN_CHECK_FORMS`, `TURNSTILE_ORIGIN`, `TURNSTILE_SCRIPT_URL`, `TURNSTILE_TOKEN_FIELD`, `TURNSTILE_TOKEN_MAX_LENGTH`, and the prop and label types (ESM + d.ts) |
| `@abyss/form-commons/<component>`                                                             | One component per entry, kebab-case: form blocks by folder (`text-input`, `richtext-input`, `sortable-sheet`, ...) and primitives by name (`button`, `dialog`, `native-select`, ...). Same exports as the root for that component                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `@abyss/form-commons/security`, `/richtext-limits`, `/json-code-editor-setup`, `/human-check` | Constant and setup entries: the CSP nonce meta name, the richtext gallery limits, the on-demand CodeMirror setup of `JsonCodeEditor`, and the Turnstile API (Human check)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `@abyss/form-commons/styles.css`                                                              | Compiled CSS: tokens + the utilities the components use, no reset                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `@abyss/form-commons/theme.css`                                                               | Tailwind v4 `@theme` mapping + tokens, for apps that run Tailwind                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `@abyss/form-commons/tokens.css`                                                              | CSS variables only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

Themes (D23): `:root` is the default look, `[data-theme='boardui']` is cms-admin (D37), and `[data-theme='site-light']` / `[data-theme='site-dark']` are the apps/web site themes (set by web `features/site-theme`; the dark block applies on screen only, print stays light).

JS has no side effects (`sideEffects` lists only CSS), so unused components
are tree-shaken.

### Per-component entries

`tsup.config.ts` builds one entry per folder in `src/components/forms/` and
per component file in `src/components/ui/`, so a new component gets its
subpath with no config change. Shared code lands in `dist/chunks/`, so
importing `button` does not load the editor. Use a subpath to lazy-load a
heavy component (tiptap ships only with `richtext-input`):

```tsx
const RichtextInput = React.lazy(() =>
  import('@abyss/form-commons/richtext-input').then((m) => ({ default: m.RichtextInput })),
);
```

Code that imports the same component from the root barrel puts it back in
the main bundle.

### Public API

The names exported from `src/index.ts` are the kit's contract, recorded in
`src/PublicApi.snapshot.ts`; `src/PublicApi.snapshot.test.ts` fails when the exports
and the snapshot disagree, or when this README does not name an exported value. Changes are additive. A rename keeps the
old name as a deprecated alias for one release; removing a name is a
deliberate edit of the snapshot and every consumer in the same change.

### Using it in an app with Tailwind v4

```css
@import 'tailwindcss';
@import '@abyss/form-commons/theme.css';
```

`theme.css` brings the tokens and its own `@source` for `dist/`, so this is
the only import. Do not add `styles.css` or `tokens.css` as well.

### Using it without Tailwind

```ts
import '@abyss/form-commons/styles.css';
```

## Tokens

`src/styles/tokens.css` has two layers: primitives (`--abyss-*`, never used
in components) and semantic tokens (`--primary`, `--destructive-soft`, ...).
Components use semantic Tailwind classes only (`bg-primary`,
`text-destructive-strong`). Status colors come as solid, `-soft` (tinted
background) and `-strong` (text on soft) variants.

## Components

### Button

Variants follow what the action does: `primary` (the one main action of a
view), `secondary` (default), `success`, `warning`, `destructive` (confirm
first), `ghost`, `link`. Sizes `sm | md | lg | icon`. `loading` keeps the
width, shows a spinner, sets `aria-busy` and disables the button.
Icon-only buttons need an `aria-label`.

### Field

Layout and a11y wiring for any control:

```tsx
<Field label="Email" description="We send the invite here." error={error} required>
  {(control) => <Input {...control} type="email" />}
</Field>
```

`control` carries `id`, `aria-invalid`, `aria-describedby` (description id,
then error id) and `aria-required`.

### TextInput

`Field` + `Input` registered with the surrounding `FormProvider`. Works with
RHF native rules and with a Zod resolver:

```tsx
const form = useForm({ resolver: zodResolver(schema), mode: 'onTouched' });

<FormProvider {...form}>
  <form noValidate onSubmit={form.handleSubmit(save)}>
    <TextInput name="email" label="Email" type="email" required />
    <TextInput name="name" label="Name" rules={{ required: 'Enter a name.' }} />
  </form>
</FormProvider>;
```

`required` (or `rules.required`) shows the marker and sets `aria-required`;
the native `required` attribute is never set, so the browser bubble does not
compete with the inline error. Use `mode: 'onTouched'` for validation after
blur.

### SelectInput and CheckboxInput

`SelectInput` is a native `<select>` inside `Field` (`options`, optional
`placeholder` as the empty first option), registered with the surrounding
`FormProvider` like `TextInput`. `CheckboxInput` binds a Radix `Checkbox` to a
boolean field; the box sits left of its label, description and error below.

### TextAreaInput, NumberInput, SwitchInput, DatePicker, DateTimePicker, TimePicker, JsonInput

All bind to the surrounding `FormProvider` like `TextInput`.

- `TextAreaInput`: multi-line text in `Field`.
- `NumberInput` (`mode="integer" | "decimal"`, required `invalidMessage`): the
  form value stays the typed **string**, so values beyond 2^53 are never
  rounded; convert at the edge (`BigInt(value)`). Empty is valid unless
  `rules.required`.
- `SwitchInput`: Radix `Switch` (`role="switch"`) for a boolean, laid out like
  `CheckboxInput`.
- `DatePicker` / `DateTimePicker`: native `date` / `datetime-local` inputs. The
  value is the native string (`YYYY-MM-DD`, `YYYY-MM-DDTHH:mm`, no zone);
  converting a datetime to an instant is the caller's job. `TimePicker`: native
  `time` input, value `HH:MM` (`HH:MM:SS` when it has seconds).
- `JsonInput` (required `invalidMessage`): dark `CodeTextarea` (line numbers, no wrap); value is the raw
  text, blank means no value, invalid JSON is an error on blur / submit. `editor="code"` uses `JsonCodeEditor` (CodeMirror, loaded on demand) instead.
  `isValidJsonText` is exported.
- `RichtextInput` (Tiptap; required `label: string` and `labels` for the toolbar
  and link prompt): value is an HTML string, an empty document is `''`. The
  extension set (`richtextExtensions`) is limited to what cms-api
  `sanitizeRichtext` keeps (p, br, hr, strong, em, u, s, code, pre, blockquote,
  h1-h6, ul, ol, li, a with http/https/mailto/tel, the text-colour `span`, `img` and
  the gallery `div`). Add a tag to the server
  allowlist before adding an extension. The server sanitizes again on write.
- `RichtextView` (`html`, `label`, optional `tools`): the same schema in a non-editable
  editor with no toolbar or form; markup outside the schema is dropped on parse.
  Alignment saves `style="text-align: ..."` on p and headings. The toolbar is
  Radix `Toolbar` (one tab stop, arrow/Home/End keys) of `IconButton`s in
  groups (history, block type menu, marks, text colour, alignment, blocks,
  link, image); a new control is one entry in `RichtextToolbar.ts`. Text
  colour is limited to `RICHTEXT_TEXT_COLORS` (mirror of the server's
  `richtextTextColors`) and saves `<span style="color: #rrggbb">`; a colour
  outside the palette is dropped on load. The optional `imageSources`
  prop (`{ upload?, library? }`, each `(insert) => void`) feeds the "Insert media"
  menu: "Upload new image", "Choose from library" (each only when given) and
  "External image link" (always); a source calls
  `insert({ src, alt, mediaId })`, which adds `<img src alt data-media-id>`.
  Image galleries: `gallerySource(current, save)` opens the host's picker and adds a "gallery" button, `labels.gallery` names the block and its actions, and `renderGallery(images)` (also on `RichtextView`) draws a stored gallery. The optional `tools` prop (`RichtextTool[]`: `undo`, `redo`, `blockType`, `bold`,
  `italic`, `underline`, `strike`, `code`, `color`, `alignment`, `bulletList`,
  `orderedList`, `blockquote`, `codeBlock`, `horizontalRule`, `link`, `image`, `gallery`) shows
  only those tools and loads only their extensions, so pasted links, images or
  headings of a tool left out are dropped; unset keeps today's toolbar. Read once,
  when the editor is created.

### MediaInput

Presentational field for one library file (cms-admin binds it to the form in `MediaField`).
`value` is a `MediaInputFile | null`. Filled: a 300 px `MediaPreview` (`field`) with overlay
`IconButton`s, then `MediaDetails` as the footer, both inside one `rounded-control border bg-card p-3` frame (error token border on a field error). Empty: a dashed 300 px area with Upload and
Choose from library. Callbacks: `onUpload` (empty Upload, e.g. open the upload dialog),
`onReplace` (Replace file), `onOpenLibrary` (Choose from library), `onRemove` (Remove from the
field, the file stays in the library), `onDelete` (footer button, delete from the library),
`onFilePick(file)` (old path: a hidden file input serves Upload and Replace file when
`onUpload` / `onReplace` are absent; `onChange` is a deprecated alias). A button shows only when
its handler (or the file input path) exists. All copy comes through `labels`; `replaceFile`,
`removeFromField`, `videoBadge`, `audioBadge` and `pdfBadge` are optional (they fall back to `replace`, `remove`, "Video").
`formatFileSize` now lives in `MediaDetails.tsx`.

`MediaPreview` (`file`, `height: 'field' | 'card'`, `labels`, `actions` overlay slot) draws the
picture or a kind icon (one map per MIME family), with a badge for video, audio and PDF
(the audio and PDF badges only when their label is given). `MediaDetails` (`file`) shows
the stored name through `FileName` (shrinking head with ellipsis, fixed `_<hash8>.<ext>` tail,
full name in `title`; `sha256` is still accepted), size, dimensions (image and video only), provider and
`updatedAt` (falls back to `createdAt`). Heights come from `--size-media-preview` and
`--size-media-card-preview`.

### SortableSheet, TablePagination, BulkActionBar

Generic table parts (all copy through `labels`; `SortableSheet` needs `labels`
only when it is selectable). `SortableSheet<TRow>`: `columns`
(`key`, `header`, `renderCell`, `sortable`, `align`, `noWrap`, `rowHeader`), `caption`, `rows`,
`getRowId`, `getRowLabel`; sorting is reported through `onSortChange(sort)`
(new key ascending, same key flips) and applied by the parent (the header shows
`aria-sort`). Passing `onSelectedChange` adds the checkbox column (header box is
indeterminate when partly selected); selection is by row id. `busy` dims the rows
while the next page loads. The header stays in view while the page scrolls when the
table fits its frame (set `--table-header-top` to the height of what sticks above
it; no ancestor may be a scroll container, so clip a card with `overflow-clip`).
`SheetSkeleton` takes the same `columns` and stands in while the first rows load.
`TablePagination`
shows, in one row, a "Rows per page" select (only with `pageSizeOptions` and
`onPageSizeChange`; copy `labels.rowsPerPage`), "from-to of total", a page select
"Page [n] of N pages" (only with `labels.pageSelect`; disabled with one page or
none) and icon previous / next buttons (named by `labels.previous` / `labels.next`).
The parent owns `page` and `pageSize`; below the `sm` breakpoint it wraps to two rows.
`BulkActionBar` shows "n selected" with one button per action (variant by
meaning) and a clear button; it renders nothing at zero selected, and `busy`
disables it.

### IconButton, Tooltip, DropdownMenu, Popover

`IconButton` is a `Button` of size `icon` with a required `label` (its
`aria-label` and tooltip text) and optional `tooltipSide`; a disabled one still
shows the tooltip on keyboard focus of its wrapper. `Tooltip` (Radix, opens after
`TOOLTIP_DELAY_MS` = 700 ms, no app-level provider needed), `DropdownMenu`
(trigger, content, item, label, separator) and `Popover` (trigger, content) are
shadcn components on the semantic tokens. `DropdownMenuItem` takes an optional
`variant` (`'default'` or `'destructive'`, exposed as `data-variant`): the
destructive one shows red text and a soft red highlight. Icons come from `lucide-react`.

### Dialog

shadcn `Dialog` (Radix): focus trap, inert page behind, Esc closes, focus
returns to the trigger. Compose `DialogContent`, `DialogHeader`,
`DialogTitle` (required for accessibility), `DialogDescription` and
`DialogFooter` (secondary left, primary right, end-aligned). Put a
`DialogClose` Cancel button in the footer; there is no corner close button.
The content closes at once; only the overlay fades, and it takes no clicks
while it fades.

## Human check

Cloudflare Turnstile for the public auth forms (D25), from
`@abyss/form-commons/human-check` or the root barrel. No app imports
Cloudflare's script or `window.turnstile` itself.

```tsx
configureTurnstile({ siteKey }); // once at startup; useTurnstile(formId, siteKey) overrides it

function LoginForm() {
  const token = useTurnstile(HUMAN_CHECK_FORMS.LOGIN);
  async function submit() {
    if (token === '') return showRequired();
    try {
      await login({ ...fields, [TURNSTILE_TOKEN_FIELD]: token });
    } finally {
      resetTurnstile(HUMAN_CHECK_FORMS.LOGIN); // a token works once
    }
  }
  return <TurnstileSlot formId={HUMAN_CHECK_FORMS.LOGIN} text={{ loading, failed, expired }} />;
}
```

- The script is added once per page on the first `useTurnstile` or
  `TurnstileSlot` mount, never at import; the kit is safe to render on the
  server. A missing site key throws an error naming `configureTurnstile`.
  After a script load error the forms show the failed text; the next mount or
  `resetTurnstile` call adds one new script element (no timer retry).
  `formId` is typed `HumanCheckForm`.
- `useTurnstile` returns the token, or `''` while none is ready or after it
  expired. Mount it together with `TurnstileSlot` of the same form id (the
  widget renders only then); `action` is the form id, `appearance` is
  `interaction-only`.
- Call `resetTurnstile(formId)` after every request that sent a token.
- CSP: allow `TURNSTILE_ORIGIN` in `script-src` and `frame-src`.

## Internals for a new input

Not exported. A new input reuses `src/components/forms/FieldWiring.setup.ts`
(`useRegisteredField` for native controls, `useRequiredFormContext` plus
`useFieldIds` for controller-based ones, `NativeFieldProps` for the props type)
and the focus / invalid classes in `src/components/ui/Control.constants.ts`.
`src/KitBoundaries.architecture.test.ts` (run by `pnpm test`) fails when those rules are copied back into a
component.
The `abyss/file-names` ESLint rule (ADR 0008, run by `pnpm lint`) fails on a file or folder under `src/` and `test/` that breaks the naming rule.

## Adding shadcn components

```bash
pnpm --filter @abyss/form-commons exec shadcn add <name>
```

`shadcn add` writes kebab-case files (`native-select.tsx`). Rename them to the file-name rule (ADR 0008: `NativeSelect.tsx`), restyle to semantic tokens and export them from `src/index.ts`.

## Scripts

| Script      | What it does                                                                                    |
| ----------- | ----------------------------------------------------------------------------------------------- |
| `build`     | tsup (ESM, d.ts; 4 GB heap, the d.ts step needs over 2 GB) + Tailwind CLI for `dist/styles.css` |
| `test`      | Vitest + Testing Library (jsdom)                                                                |
| `lint`      | Oxlint (base-config + react, jsx-a11y, vitest) then ESLint (base-config, react-hooks)           |
| `typecheck` | `tsc --noEmit`                                                                                  |

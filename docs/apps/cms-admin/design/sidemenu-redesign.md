# cms-admin side menu redesign (proposal)

- Status: variant F approved by the user (2026-12-28) and built on `feature/sidemenu-redesign`. The rules in force are cms-admin ADM-2 and ADM-4; this page keeps the reasons and the variants not chosen.
- Direction (user, 2026-12-28): separate the areas clearly without a stiff, AI-made look; sensible and clear comes before following BoardUI or beUI.
- Source: user request after FX23 (`.agent-state/fixes/FX23/report.md`, `repro.md`): "bạn có thể kết hợp beUI + boardUI để đề xuất một UI sidemenu mới không? nếu được thì làm một bảng nháp hoặc hình ảnh đề mô để tôi duyệt trước khi làm".
- Mock: [sidemenu-redesign-mock.html](sidemenu-redesign-mock.html) (open in a browser; the current menu and F side by side).
- Builds on: cms-admin SPEC ADM-2, ADM-3, ADM-4, ADM-9, ADM-10, ADM-19, ADM-20 (BoardUI look, beUI motion). Navigation design: [admin-navigation.md](../../../modules/admin-navigation.md).

## What the eye does not see today (FX23, measured)

| #   | Problem                                                                                                                                     | Measured                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| P1  | A section heading is smaller than the rows it groups, in the same colour                                                                    | heading 12 px / 500 / neutral-600; rows 14 px / 400 / neutral-600 |
| P2  | A sub-group toggle (Single types, Collection types) looks like a heading: two icon rows stacked under "Content"                             | both: icon 16 px + label + same colour                            |
| P3  | Three sections, two layouts: Content is nested two levels, Utilities and System settings are flat with no icon                              | Content items x = 46 px, others x = 21 px                         |
| P4  | No rhythm: the gap above a heading is about the gap between rows                                                                            | rows 36 px, gap 2-4 px, section gap 20 px with a 16 px top pad    |
| P5  | Section divider nearly invisible; none after the brand row                                                                                  | neutral-200 on neutral-100 = 1.11:1                               |
| P6  | Only the active pill is strong, so the eye lands on it and not on the structure; a collapsed group that holds the active page gives no hint | -                                                                 |

## What each library gives

Checked against the source on 2026-12-28 (BoardUI `dashboard-sidebar.tsx`, beUI `animated-sidebar`).

| Part                   | Source                                                                                             | In F                                                                               |
| ---------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Section title          | BoardUI: 14 px medium, sentence case, grey, no fill. beUI: 11 px uppercase                         | sentence case as in BoardUI; darker, bolder and on a chip (ours)                   |
| Space between sections | BoardUI: 24 px, no divider                                                                         | 28 px, no divider                                                                  |
| First-level row        | BoardUI: 20 px icon, medium, secondary text colour                                                 | same icon and weight; near-black text, so it stands apart from its children (ours) |
| Second-level row       | BoardUI: indented to the parent's label, no line or dot. beUI: guide line, dot when it has no icon | as BoardUI                                                                         |
| Selected row           | BoardUI: gradient on the first level, neutral fill on the second                                   | one light blue style on both levels (ours)                                         |
| Open and close motion  | beUI (ADM-20 "Menu groups")                                                                        | unchanged                                                                          |

Not taken: BoardUI tab row, quick search, count badges, account footer; beUI icon rail, sliding highlight (needs the `motion` package), workspace switcher.

## The proposal

### Variant F (chosen)

| Level            | Rows                                                                                                                                                    | Type                                | Colour                                                    | Mark                                                               | Left edge                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------- |
| Section title    | Content, Utilities, System settings                                                                                                                     | 14/20 px, weight 600, sentence case | neutral-950 on a neutral-250 chip (#e0e0e0), 15.0:1       | chip that hugs the text, `--radius-item` (8 px), padding 3 px 8 px | chip at 0, text at 8 px      |
| First-level row  | Single types, Collection types (toggles); File Library, Backups, Schema builder, Users, Roles and permissions, API tokens, Reviewers, Audit log (links) | 14/20 px, weight 500                | neutral-950 on neutral-100, 18.5:1; icon neutral-600      | 20 px icon                                                         | icon at 8 px, label at 36 px |
| Second-level row | document types under a toggle                                                                                                                           | 14/20 px, weight 400                | neutral-600 on neutral-100, 7.3:1                         | none                                                               | label at 36 px               |
| Selected row     | either level                                                                                                                                            | 14/20 px, weight 600                | blue-700 on blue-150 (#cce2ff), 5.2:1; icon the same blue | flat fill; no bar, gradient or shadow                              | as its level                 |

Left edges are measured from the content edge of the panel (inside its 8 px padding).

- **Left edge:** the logo, title text and icons share one line, 16 px from the panel edge.
- **Rhythm:** first-level rows 36 px high; second-level rows 32 px from `md` up and 36 px in the mobile sheet, for touch. 2 px between rows, 8 px more after the last child of a sub-group that another row follows, 8 px under a title, 28 px between sections. Space and titles separate the sections; there are no dividers, guide lines or dots.
- **Title chip:** one colour for every section (user: only the title's background, not the whole group, and one colour). It hugs the text, so it does not read as a table header, and it is darker than the hover fill (1.11:1 against it, 1.23:1 against the panel), so it does not read as a hovered row. It is not a link and does not change on hover.
- **Selected row:** the light blue fill matches how the CMS already marks a selection (table rows in ADM-17, Schema builder fields, diff options). Solid blue then stays with actions and switched-on controls. It keeps `aria-current="page"`.
- **Why blue-150 and not `--info-soft`:** on the grey panel blue-50 is 1.02:1 and almost disappears; blue-150 is 1.23:1. The heavier text is the cue that does not rely on colour.
- **No left bar** (user, 2026-12-28): with a blue fill, blue text and heavier type it would be a fourth cue for the same state, and it gives the menu a default AI-made look. Trade-off: the selection is a little harder to spot for people who do not see the hue.
- **Hover:** neutral-200 fill, unchanged (`--sidebar-hover`, which the loading skeleton also uses); second-level text and first-level icons darken to neutral-950. A selected row keeps its own colours.
- **Toggle row:** chevron at the right, pointing right when closed and turning 90 degrees when open. A closed toggle whose group holds the open page has weight 600, a 6 px blue dot before the chevron and `aria-current="true"`, so a screen reader hears it too; no new copy. The open page's own link keeps `aria-current="page"`.
- **Restricted role:** shows only its sections, in the same layout. Welcome panel (ADM-11) unchanged.
- **Mobile sheet:** the same `SideMenu`, same styles.
- **Loading and error rows:** skeleton bars start at the second-level label edge (36 px), so nothing shifts when the items arrive; the error row and its retry stay as they are.

### Variants not chosen (no longer in the mock)

| Variant      | What it was                                                                            | Why not                                                                         |
| ------------ | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| B            | uppercase labels, dividers, guide line with dots, 16 px icons                          | many small marks that add noise, not information                                |
| D            | B plus a full-width neutral-200 strip on each heading                                  | reads as a table header and looks like the hover fill                           |
| D blue       | D with a blue-50 strip                                                                 | blue means selection, so every heading looks selected                           |
| E1           | E without a title background                                                           | the user wants a background on the title                                        |
| E2           | E with the solid blue gradient on the selected row                                     | the selected row outweighs the titles                                           |
| E3           | grey first-level rows, selected text at weight 500, all rows 36 px, title chip 4 px in | parent and child rows look alike; the selection relies on hue; three left edges |
| E3 uppercase | E3 with 12 px uppercase titles                                                         | reads as a status label, not as a section name                                  |

## Ownership, names, extension

- **Owner:** `components/layouts/SideMenu.tsx` renders every level; `MobileMenu.tsx` and `AppShell.tsx` only host it. No new module.
- **Names:** `SubGroup` and `MenuSection` (its `h2` is the section title), `FIRST_LEVEL_ROW_CLASS`, `SECOND_LEVEL_ROW_CLASS`, `CURRENT_LINK_CLASS` and `LINK_CLASS_BY_LEVEL`; `isHidingCurrentPage` on a sub-group drives the toggle dot.
- **Tokens:** new primitives `--abyss-blue-150` (#cce2ff) and `--abyss-neutral-250` (#e0e0e0); new semantic `--sidebar-heading` (neutral-250 in `boardui`; the `:root` default is `--muted`, which the site themes inherit). In the `boardui` theme `--nav-active` becomes blue-150, `--nav-active-foreground` blue-700; `--gradient-nav-active` is removed (no user left); `--nav-indicator` stays transparent and `--sidebar-hover` stays neutral-200.
- **Icons:** File Library `Image`, Backups `DatabaseBackup`, Schema builder `Blocks`, Users `Users`, Roles and permissions `ShieldCheck`, API tokens `KeyRound`, Reviewers `UserCheck`, Audit log `ScrollText` (all lucide). An item without an icon keeps the empty slot, so labels stay aligned.
- **Extension:** a new first-level page adds one `navItems` entry with its `icon` in its own view or feature file; a new section is one `NAV_SECTIONS` entry plus one copy label. Nothing in `SideMenu.tsx` changes for either.

## File map (one builder, one task; style and markup only)

| Module                       | File                                                                                                                                                                                   |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| form-commons styles          | `packages/form-commons/src/styles/tokens.css` (tokens above)                                                                                                                           |
| form-commons styles          | `packages/form-commons/src/styles/theme.css` (`--color-sidebar-heading`)                                                                                                               |
| cms-admin layouts            | `apps/cms-admin/src/components/layouts/SideMenu.tsx` (+ `SideMenu.test.tsx`)                                                                                                           |
| cms-admin config             | `apps/cms-admin/src/config/NavSections.constants.ts` (drop top-level section icons; optional `icon?: LucideIcon` on `NavItem`)                                                         |
| cms-admin views and features | `views/Views.registry.ts`, `features/backups/Backups.queries.ts`, `features/audit-logs/AuditLogs.queries.ts`, `views/schema-builder/useSchemaBuilderNavItems.ts` (one `icon` per item) |
| docs                         | `docs/apps/cms-admin/SPEC.md`, `docs/modules/admin-navigation.md`, `CHANGELOG.md`                                                                                                      |

Type `Chore` if it counts as a look change with no new behaviour (FX23 was routed `Chore`), else `Feature` (ADM-4 changes); the validator decides.

## Spec impact (written when the draft is applied)

- **ADM-2:** the sidebar title chip is neutral-250; the selected sidebar row is blue-150 with blue-700 text. In the contrast table, "white on blue-600 / blue-700" no longer covers the active nav item; add blue-700 on blue-150 (5.2:1) and neutral-950 on neutral-250 (15.0:1).
- **ADM-4:** the levels, row heights, spacing, hover and toggle dot above; the active item changes from the accent gradient with white medium text to the light blue fill with blue-700 text, weight 600.
- **D37 "Accent gradient":** primary and destructive buttons only; the active nav item leaves the list.
- **Unchanged:** ADM-9 focus ring, ADM-10 (no new screen, route, item, copy or dependency), ADM-20 motion, and D37's rule that beUI is a source for motion only.
- **Checks for qc (tier 2):** size, weight and colour of each level at 1440 px and 390 px; 28 px between sections; second-level rows 32 px on desktop and 36 px on mobile; title text and icons on one left line; same selected style on both levels; toggle dot and `aria-current="true"` only when its closed group holds the open page; a long item name wraps inside its row; restricted role sees only its sections; focus ring visible on a selected row by keyboard; new contrast pairs.

## Licences

- **BoardUI** ([licence](https://www.boardui.com/license)): only the Free part is MIT, and the project already uses only that (ADM-10). Pro source and "recognisable derivatives" may not be published in a public repo; the competition clause bars copying its designs into a UI kit or template. This proposal takes no BoardUI code, only general layout ideas of the free Sidebar block, rebuilt on form-commons tokens, so no notice is needed. Do not copy Pro templates or the Pro sidebar variants.
- **beUI** ([beui.dev](https://beui.dev)): the public library is MIT (commercial use and change allowed; a copy or substantial portion of its source must keep the copyright and licence notice). beUI Pro is a separate paid licence and is out of scope (ADM-10). This proposal rebuilds the behaviour in our own CSS with no beUI source, so no notice is needed; if a builder ever copies beUI source, the MIT notice goes with it.
- Icons: lucide-react (ISC), already a dependency.

## Questions for the user

Answered (2026-12-28): variant F, sentence-case titles, light blue selected row without a left bar.

Not in this proposal, each a later feature if wanted: icon rail (collapse to 68 px), count badges on the two toggles, opening only the group that holds the current page (with every group open the menu is still taller than a laptop screen), account block at the bottom of the panel.

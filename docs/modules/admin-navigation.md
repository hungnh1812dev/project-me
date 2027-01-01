# cms-admin navigation: side menu

## Frame

`components/layouts/AppShell.tsx` draws a side menu from `md` up and a scrolling
`<main>`, with a top bar and the reviewer banner. Below `md` the top bar's Menu
button opens the same `SideMenu` in a dialog sheet (`MobileMenu.tsx`).

## Sections and items

Sections come from `config/NavSections.constants.ts`: Content (sub-sections
Single types and Collection types), Utilities and System settings.

| Section         | Items (subject needed)                                                                                                     | Source                                             |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Content         | one link per content type, by kind                                                                                         | `features/content/useContentNavItems.ts`           |
| Utilities       | Media library (`media`), Backups (`backups`), Schema builder (owner)                                                       | `views/Views.registry.ts`, backups, schema builder |
| System settings | Users (`accounts`), Roles (`roles`), API tokens (`api_tokens`), Reviewers (`reviewer_settings`), Audit logs (`audit_logs`) | `views/Views.registry.ts`, audit logs              |

## Behaviour

- An item shows only when `useCallerAccess().can(subject, action)` allows it.
  The owner sees everything; other accounts use the permission rows of the
  signed-in user; a reviewer may only read its readable subjects.
- A section with no visible item is not drawn.
- While access is ready, nothing is loading or failed and no item is visible,
  a welcome panel replaces the menu.
- Data-backed items (content types) show skeleton rows while loading and a
  retry when loading fails.
- Sub-groups collapse; the open state is kept in `localStorage`.
- Links go through the leave guard, so unsaved changes ask first.
- The user menu (`UserMenu.tsx`) holds Profile, Change password, Security and
  Sign out; reviewers get their own menu.

## Adding an item

A page adds a nav item with `section`, `subject` and `action` in
`views/Views.registry.ts`; a data-backed source adds a `useNavItems` hook; a new
section is one entry in `NAV_SECTIONS` plus its label.

## Decisions (all as recommended)

- **Q-SM1: where a single-type link goes.** Recommended: `/content/:slug`; for a `single` type the page opens the one document's edit form, or the create form when none exists (planned change in `features/content`; today the list page shows a "not a collection" notice). Alternative: the link goes to the list page and keeps the notice (no behaviour change, but the link is a dead end).
- **Q-SM2: "permissions" and "users".** There is no separate permissions page; a role's permissions open from the Roles list (`/roles/:roleId`). Recommended: one item "Roles and permissions" (route `/roles`), and the "Accounts" label becomes "Users" (copy only, route `/accounts` unchanged). Alternative: keep "Roles" and "Accounts" labels as they are.
- **Q-SM3: personal settings and sign-out.** Recommended: in the user block at the bottom of the menu (they are about the signed-in person, not the system). Alternative: Security settings as the first item under System settings.
- **Q-SM4: collapsible menu on desktop.** Recommended: no collapse in v1 (text-only menu, no icon set needed). Alternative: a collapse toggle to a narrow rail (needs an icon per item and a remembered preference).

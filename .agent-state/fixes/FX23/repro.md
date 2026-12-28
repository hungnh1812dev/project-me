# FX23 repro (qc, 2026-12-28, tier 2, HEAD 00c1f721)
Result: reproduced (as a design weakness; the spec has no clarity rule that fails, see Expected)
Steps:
1. Open http://admin.domain.localhost:5173/login, sign in as the owner (admin) account; viewport 1440x900.
2. Look at the sidebar on the dashboard (Content open), then open File Library (active item) and collapse "Single types".
3. Sign in as the restricted account (e2e-reader, role guest) in an isolated browser context; look at the sidebar.
4. Resize to 390x844, open "Menu" (mobile sheet).
Observed (measured in the browser):
- Section heading (h2 "Content", "Utilities", "System settings"): 12 px, weight 500, colour rgb(82,82,82), no uppercase, no letter spacing. Contrast on the panel rgb(247,247,247): 7.29:1 (passes 4.5:1).
- Items and toggles ("Single types", "Collection types", every link): 14 px, weight 400, the same rgb(82,82,82), the same 7.29:1. So a heading differs from an item only by 2 px SMALLER size and +100 weight, same colour. The heading is smaller than the things it groups, so the hierarchy is inverted.
- "Single types" and "Collection types" are expandable toggles that look exactly like section headings with an icon: same icon + 14 px text + chevron. Under "Content" the reader sees a heading (icon, 12 px) directly above a toggle (icon, 14 px): two icon rows stacked, hard to tell which is the group and which is a sub-group.
- Utilities and System settings headings have an icon but their items have none and sit at x=21, flush with the heading text box; Content items sit at x=46 (indented, with a left rule). Three sections, two different layouts: Content is nested two levels, the other two are flat.
- Gap between a heading and its first item is small, and the gap above a heading is about the same as between items (items are 36 px high, spacing 4 px, no extra group padding except the divider): "System settings" and "Users" read as one block of 6 same-looking rows.
- Section divider (`border-top` 1 px, rgb(235,235,235) on rgb(247,247,247)): contrast 1.11:1, nearly invisible. It exists only before "Utilities" and "System settings"; there is no divider after the brand block before "Content".
- Active item: blue gradient fill, white text, weight 500; clearly visible. It is the only strong element, so by eye the eye lands on it, not on section structure.
- Restricted role (guest): sees only the Content section (Single types and Collection types, fewer items). Utilities and System settings are hidden, as ADM-11 says. The dashboard "Quick Actions" region is empty for this role (heading with no cards): outside the scope of this report.
- Mobile sheet: same layout, same 12 px / 14 px values; same weaknesses.
- No dark mode in the app (ADM-10), so nothing to check there.
- Console: only two 401 on /login before sign-in (expected).
Expected: no spec requirement on section clarity. `docs/apps/cms-admin/SPEC.md` ADM-2 requires every text pair at 4.5:1 (passes: 7.29:1) and hairlines neutral-200 (the 1.11:1 divider is by spec); ADM-4 only says "the sections of today's menu in today's order", items 36 px, active item gradient. So this is a design improvement, not a bug.
Evidence (screenshots in /Users/hungnguyenhuy/workspace/projects/project-me/code/.agent-state/fixes/FX23/):
- admin-default.png (admin, default, Content open)
- admin-active-collapsed.png (File Library active, Single types collapsed)
- reader-default.png (restricted role)
- admin-mobile.png (390 px sheet)
Suspected: apps/cms-admin/src/components/layouts/SideMenu.tsx (heading classes 12 px / weight 500 / `text-muted-foreground` equal to item colour; divider `border-t` with the neutral-200 token); MobileMenu.tsx the same; token values in the cms-admin stylesheet. The toggle rows reuse the heading's icon style.
Suggested directions for routing (not done): (a) small style change in SideMenu.tsx and MobileMenu.tsx: heading in small caps / uppercase with letter spacing, colour neutral-600 or lighter than items, more space above the heading (for example 16 to 24 px) and a darker divider (needs a spec edit of ADM-2/ADM-4); items of Utilities and System settings indented like Content items, or icons on items instead of on headings; (b) a design change: headings without icons, or items with icons, so the icon marks one level only.
Test: none (visual judgement; no spec states a rule, nothing to assert).
Tried: admin and restricted role, desktop 1440 and mobile 390, default / active / collapsed states, computed styles and contrast in the page. Dark mode does not exist.

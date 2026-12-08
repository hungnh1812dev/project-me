# ADR 0030: The web takes a light and a dark site theme from shared tokens, one theme owner, one scroll owner and a footer from `module-footer`

- Status: implemented (2026-12-08, feature web-design-system, c6f76a50..27c0f587)
- Date: 2026-12-07
- Asked by: web WEB-14 ("The token map, the theme names and the font load are decided in `DESIGN web-design-system`"), web RULES "Site theme (WEB-14)" 2 and 5, public-site PS-18 "Back to top" (library, CSP fit, reduced motion, pages that load it); feature 69 `web-design-system`
- Spec: WEB-14 in [docs/apps/web/SPEC.md](../apps/web/SPEC.md); PS-1 `ModuleFooter`, PS-3 `module-footer`, PS-16, PS-17, PS-18 in [docs/flows/public-site/SPEC.md](../flows/public-site/SPEC.md); canonical-values "Site theme"; D17, D23
- Reference look: `sample/design-system/hungnh-personal-site/tokens.css`, `.../MASTER.md` and `sample/cv-type-b-preview.html` in the working tree (untracked, never committed; every value this design uses is copied below). The site colour values of decision 2 are not the sample's: they were re-chosen with the `ui-ux-pro-max` skill (Q-WDS3, user 2026-12-07); radii, shadows, motion and type faces still come from the sample
- Rules for the tasks of this design: `code-standards` §2, §4; `docs/global/RULES.md` "Naming", "Design tokens and themes (D23)", "Production config and security headers (D17)"; `docs/apps/web/RULES.md` "Layers", "Page layout", "Site theme (WEB-14)", "CSP (D17)", "Mock fallback (WEB-5)"; `docs/flows/public-site/RULES.md`; for `module-footer` `docs/flows/content-modeling/RULES.md` and `docs/apps/cms-api/RULES.md` "Module directions and layers"; `ui-direction`

## Context (checked on the repo, 2026-12-07, HEAD c6f76a50 plus the applied spec)

1. form-commons `src/styles/tokens.css` holds primitives (oklch, Tailwind slate steps among them) and two theme blocks: `:root` (palette A, today the web) and `[data-theme='premium']` (cms-admin, ADM-1). `theme.css` maps semantic tokens to Tailwind names; web `global.css` imports it. Web components already read semantic tokens only (no hex, palette class or `dark:` outside the CV views).
2. The CV-B page loads Archivo, Space Grotesk and JetBrains Mono with `next/font/google` in `views/cv-type-b/PageCvB.tsx` as `--cv-b-face-*` variables on its wrapper (ADR 0029 decision 4); ADR 0029 decision 6 says the loaders move to one `libs/` file when a second page needs the faces.
3. The page CSP (D17, `utils/ContentSecurityPolicy.rules.ts`): `script-src 'self' 'nonce-<n>' 'strict-dynamic'`, `style-src 'self' 'nonce-<n>'`, `font-src 'self'`. The root layout already reads the nonce (`CspNonce`, `ConsentGate`).
4. The header is `components/layouts/SiteHeader.tsx` (server, loads `features/site-header`), with `SiteNav`, `MobileNavDrawer`, `AccountMenu`; built-in words sit in `configs/LastResort.constants.ts` (`MOBILE_NAV_TEXT`). The consent module keeps its choice in `localStorage` (`useConsentChoice.ts`) and its banner is a fixed `z-50` region (`ConsentGate.tsx`).
5. The content engine has no item-count limit for a repeatable component (no `max` in any schema, none in `content-types`).

## Options considered

### A. Theme names

1. **Chosen: `site-light` and `site-dark`.** Says whose themes they are next to `premium`; the stored choice (`light`, `dark`, canonical-values) maps to them in one map.
2. `light` and `dark`: same words as the stored value, but `premium` is light too, so `light` would read as "any light theme".
3. Replace `:root` with the site light values: changes the default look under every app that sets no theme and breaks the D23 rule "the default equals the look the default apps have today".

### B. First paint in the chosen theme

1. **Chosen: a small inline `<script nonce>` in `<head>`** built from the same constants the theme button uses (Q-DS2). The server renders `data-theme="site-light"`; the script switches it before the first paint. No library, no cookie, no CSP change.
2. `next-themes`: does the same with a dependency and its own storage format; the spec asks for no new library.
3. A cookie read by the server: no script, but a cookie on every request (Q-DS2 trade-off, not chosen).

### C. Print always light

1. **Chosen: the dark block sits inside `@media screen`.** Print never matches it, so it uses the light values; nothing is written twice and no print script runs.
2. A `@media print` block that repeats the light values (as the sample does): every light value twice.
3. `beforeprint` / `afterprint` handlers (the mockup): fails where print events do not fire (headless PDF).

### D. Scroll owner for back to top (web RULES "Site theme (WEB-14)" 5)

1. **Chosen: Lenis (`lenis`, MIT, no dependencies), only for the code-driven scroll, loaded on demand.** `smoothWheel: false`, so wheel, touch and keyboard scrolling stay native everywhere; an instance lives only for one scroll and is destroyed when it ends. Under `prefers-reduced-motion` Lenis is never loaded.
2. Lenis for the whole page (smooth wheel): changes how every page scrolls, fights the Radix scroll lock and nested scroll areas, and needs `data-lenis-prevent` on drawers and dialogs; nothing in the spec asks for it.
3. Native `window.scrollTo({ behavior: 'smooth' })`: no library, but no control of duration or easing and a different feel per browser; the user asked for a smooth-scroll library (PS-18).
4. GSAP ScrollToPlugin: larger, and a licence to check for one button.

### E. Where the footer text comes from

Fixed by the spec (Q-DS4): the new single type `module-footer`. Open here only its shape (decision 7).

## Decision

### 1. Module ownership and names

| Responsibility | Owner (one each) | Interface |
|---|---|---|
| Theme values (colours, radii, shadows, motion, type faces per theme) | form-commons `src/styles/tokens.css`, mapped in `theme.css` (D23) | semantic CSS variables and their Tailwind names |
| Which theme is on (stored choice, device setting, first paint, the toggle) | new web module `features/site-theme` (web RULES "Site theme (WEB-14)" 2) | `THEME_BOOT_SCRIPT`, `useSiteTheme()`, `ThemeButton` |
| Font files, loaded once for every page | `libs/SiteFonts.ts` (ADR 0029 decision 6 move) | `SITE_FONT_VARIABLES` (class names for `<html>`) |
| Every code-driven page scroll | `libs/PageScroll.ts` (web RULES "Site theme (WEB-14)" 5) | `scrollPageToTop(): Promise<void>` |
| Footer text and the shown links (PS-1 `ModuleFooter`) | new web module `features/site-footer` | `loadModuleFooter()`, `MODULE_FOOTER_QUERY`, `shownFooterLinks()` |
| Layout chrome: brand, header, footer, floating buttons | `components/layouts` (as the header today) | `SiteBrand`, `SiteHeader`, `SiteFooter`, `FloatingButtons` |
| Decorative icons of the chrome (one set: Heroicons outline, MIT, as CV-B) | `components/SiteIcon.tsx` | `SiteIcon({ name, className })` |
| `module-footer` content type | cms-api `content/schemas/module-footer` (content engine, as `module-consent`) | GraphQL `moduleFooter` |

Dependencies run one way: `app/layout.tsx` → `components/layouts` → `features/site-theme`, `features/site-footer`, `features/site-header`, `features/consent`, `libs`, `components/SiteIcon` → `utils`, `configs`. `libs/` imports nothing from `components/`; `features/site-theme` imports only `components/SiteIcon` (the icons of `ThemeButton`; Q-WDS1, user 2026-12-07) and nothing else from `components/`.

### 2. Token map (form-commons `tokens.css`)

Source order (Q-DS3) for radii, shadows, motion and type faces: `tokens.css` of the sample, then the mockup, then `MASTER.md` only where neither gives a value.

**Colours (Q-WDS3, user 2026-12-07; design `site-colour-tokens`, planner 2026-12-07).** Chosen with the `ui-ux-pro-max` skill (v2.13.0), not copied from the sample:
- *Light* is the skill's palette "Resume / CV Builder" (product search "professional portfolio navy slate"; the `--design-system` run for a minimal developer portfolio gave the same type faces as Q-DS3 and the style "Minimalism & Swiss Style"): navy primary `#1E3A5F`, slate neutrals, page `#F8FAFC`, white cards. Its secondary blue `#2563EB` and section accent are not mapped (one muted primary hue, `ui-direction` 1).
- *Dark* is the tonal variant of the same palette by the skill's `color-dark-mode` rule (lighter, desaturated steps, not inverted colours; contrast tested on its own): slate-900 page, slate-800 cards and a lifted muted step from its "Developer Tool / IDE" dark palette, so cards stand off the page by tone and not by near-black; primary `#60A5FA` (the light navy one hue lighter) with dark ink on it; every hover one step lighter, so dark ink on a hovered fill keeps its contrast.
- *Contrast:* every text pair in the table below holds WCAG AA 4.5:1 and every control edge and focus ring 3:1, in both themes (ratios in the last table of this decision). Q-WDS2 holds: dark `--destructive-foreground` is `#0B1120` on `#EF4444` (5.0:1); white (3.76:1) is not used.
- *Derived* marks a value that is in neither the skill's palette nor the sample (a hover, soft or strong step, a control edge), chosen for its contrast.

**New semantic tokens** (additive; `:root` default keeps today's look of palette A and `premium`, D23):

| Token | `:root` default | Tailwind name (`theme.css`) | Use |
|---|---|---|---|
| `--header` | `var(--card)` | `bg-header` | the header bar fill |
| `--shadow-raised` | `var(--shadow-overlay)` | `shadow-raised` | floating buttons, nav sub list, quick-links menu |
| `--font-family-display` | `var(--font-family-sans)` | `font-display` | headings and the app name |
| `--font-family-mono` | `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace` (Tailwind's default, so `font-mono` in cms-admin is unchanged) | `font-mono` | small meta text |

**New primitives** (hex, the format of the sample-only steps; Tailwind steps named after their step): `--abyss-slate-800` `#1E293B`, `--abyss-blue-300` `#93C5FD`, `--abyss-blue-400` `#60A5FA`, `--abyss-site-navy-600` `#1E3A5F`, `--abyss-site-navy-700` `#162C49`, `--abyss-site-mist` `#E9EEF5`, `--abyss-site-night-muted` `#273449`, `--abyss-site-night-edge` `#748499`, `--abyss-site-night-ink` `#0B1120`, `--abyss-site-red-300` `#FCA5A5`, `--abyss-site-red-400` `#F87171`, `--abyss-site-red-500` `#EF4444`, `--abyss-site-red-600` `#DC2626`, `--abyss-site-green-300` `#86EFAC`, `--abyss-site-green-400` `#4ADE80`, `--abyss-site-green-500` `#22C55E`, `--abyss-site-green-950` `#052E16`, `--abyss-site-amber-300` `#FCD34D`, `--abyss-site-amber-500` `#F59E0B`. Existing slate primitives already hold the other values: slate-0 `#FFFFFF`, slate-50 `#F8FAFC`, slate-100 `#F1F5F9`, slate-200 `#E2E8F0`, slate-300 `#CBD5E1`, slate-400 `#94A3B8`, slate-500 `#62748E` (`oklch(0.554 0.046 257.417)`), slate-600 `#475569`, slate-700 `#334155`, slate-900 `#0F172A`. No primitive is added for a value no block uses (the earlier `--abyss-site-night`, `--abyss-site-night-card` and the literal `#16a34a` hover go).

**Blocks.** `[data-theme='site-light'], [data-theme='site-dark'] { color-scheme: light; <light values and every shared value> }`, then `@media screen { [data-theme='site-dark'] { color-scheme: dark; <dark values> } }` (option C). A token not listed keeps its `:root` value in both themes (the status `-hover`, `-soft`, `-strong` tokens in light, `--code*`, `--focus-edge: transparent`, `--size-*`).

| Semantic token | site-light | site-dark | Source |
|---|---|---|---|
| `--background` | `#F8FAFC` | `#0F172A` | skill palette background / dark tonal (slate-900) |
| `--foreground` | `#0F172A` | `#F8FAFC` | skill palette foreground |
| `--card`, `--popover`, `--nav-active` | `#FFFFFF` | `#1E293B` | skill palette card / dark tonal (slate-800); the active nav pill is a card pill (PS-16) |
| `--card-foreground`, `--popover-foreground` | `#0F172A` | `#F1F5F9` | skill palette card foreground |
| `--muted`, `--accent` | `#E9EEF5` | `#273449` | skill palette muted / "Developer Tool" dark muted, lifted (nav group, hover fill) |
| `--muted-foreground` | `#475569` | `#94A3B8` | skill palette muted foreground |
| `--accent-foreground` | `#0F172A` | `#F8FAFC` | foreground |
| `--border` | `#E2E8F0` | `#334155` | derived: header, footer and panel lines (dividers, no ratio required) |
| `--secondary-border` | `#CBD5E1` | `#475569` | skill palette border / dark tonal (outlined buttons) |
| `--input` | `#62748E` (`--abyss-slate-500`) | `#748499` | derived: 3:1 (WCAG 1.4.11) on card and page |
| `--ring`, `--primary`, `--info`, `--nav-active-foreground`, `--nav-indicator` | `#1E3A5F` | `#60A5FA` | skill palette primary and ring / dark tonal |
| `--primary-hover` | `#162C49` | `#93C5FD` | derived: one step darker in light, lighter in dark |
| `--primary-foreground` | `#FFFFFF` | `#0B1120` | skill palette on-primary / dark ink |
| `--secondary` | `#FFFFFF` | `#1E293B` | outlined button fill = card |
| `--secondary-hover` | `#F1F5F9` | `#334155` | derived |
| `--secondary-foreground` | `#334155` | `#E2E8F0` | derived |
| `--destructive` | `#DC2626` | `#EF4444` | skill palette destructive (both dark palettes of the skill use `#EF4444`) |
| `--destructive-foreground` | `#FFFFFF` | `#0B1120` | skill palette on-destructive / Q-WDS2 |
| `--destructive-hover` / `-soft` / `-strong` | `:root` | `#F87171` / `rgb(239 68 68 / 0.12)` / `#FCA5A5` | derived (hover lighter, so the dark ink keeps 4.5:1) |
| `--success` / `-foreground` | `:root` | `#22C55E` / `#052E16` | the skill's dark "run green" / derived ink |
| `--success-hover` / `-soft` / `-strong` | `:root` | `#4ADE80` / `rgb(34 197 94 / 0.12)` / `#86EFAC` | derived |
| `--warning` / `-soft` / `-strong` | `:root` | `#F59E0B` / `rgb(245 158 11 / 0.12)` / `#FCD34D` | derived |
| `--info-soft` / `-strong` | `:root` | `rgb(96 165 250 / 0.14)` / `#93C5FD` | derived |
| `--header` | `rgb(255 255 255 / 0.90)` | `rgb(15 23 42 / 0.85)` | page tone, translucent under the header blur (PS-16) |
| `--shadow-overlay` | `0 25px 50px -12px rgb(15 23 42 / 0.25)` | `0 25px 50px -12px rgb(0 0 0 / 0.75)` | `--shadow-modal` |
| `--shadow-raised` | `0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)` | same | mockup `shadow-lg` (no dark variant there) |
| `--shadow-card` | `0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)` | same | mockup `shadow-sm` (active pill) |
| `--radius-control` / `--radius-item` | `0.5rem` | same | `--radius-md` (buttons, menu rows) |
| `--radius-surface` | `0.75rem` | same | `--radius-lg` (panels, menus) |
| `--radius` | `0.375rem` (as `:root`) | same | `--radius-sm` |
| `--duration-fast` / `--duration-base` | `150ms` / `200ms` | same | MASTER "200-250ms", WEB-14 "at most 200 ms" |
| `--font-family-display` | `var(--font-face-display, ui-sans-serif), system-ui, sans-serif` | same | Archivo (Q-DS3) |
| `--font-family-sans` | `var(--font-face-body, ui-sans-serif), system-ui, sans-serif` | same | Space Grotesk |
| `--font-family-mono` | `var(--font-face-mono, ui-monospace), monospace` | same | JetBrains Mono |

Not mapped: the skill palette's secondary `#2563EB` and accent, the sample's `--color-surface`, `--color-card-elevated`, `--color-subtle-foreground`, `--shadow-sheet` and MASTER's spacing scale: no part of WEB-14 or PS-16..PS-18 uses them (Tailwind's spacing stays). The light status tokens keep their `:root` values (palette A, already AA on white and on `#F8FAFC`). The CV-A and CV-B sheet tokens stay in web `app.css` and never read a site token (Q-DS6).

**Contrast of the map** (WCAG 2.x relative luminance; a translucent value composited on what lies under it: `--header` on `--background`, `-soft` on `--card`):

| Pair (text on fill, or edge on fill) | Needed | site-light | site-dark |
|---|---|---|---|
| foreground on background | 4.5 | 17.06 | 17.06 |
| foreground on card | 4.5 | 17.85 | 13.98 |
| card-foreground on card | 4.5 | 17.85 | 13.35 |
| foreground (accent-foreground) on muted | 4.5 | 15.31 | 11.99 |
| muted-foreground on background | 4.5 | 7.24 | 6.96 |
| muted-foreground on card | 4.5 | 7.58 | 5.71 |
| muted-foreground on muted | 4.5 | 6.50 | 4.89 |
| foreground and muted-foreground on header | 4.5 | 17.71 / 7.52 | 17.06 / 6.96 |
| primary (links, active pill text) on background / card / muted | 4.5 | 10.99 / 11.50 / 9.87 | 7.02 / 5.75 / 4.94 |
| primary-foreground on primary / primary-hover | 4.5 | 11.50 / 14.09 | 7.41 / 10.44 |
| secondary-foreground on secondary / secondary-hover | 4.5 | 10.35 / 9.45 | 11.87 / 8.40 |
| destructive-foreground on destructive / destructive-hover | 4.5 | 4.83 / `:root` | 5.00 / 6.81 |
| success-foreground on success / success-hover | 4.5 | `:root` | 6.54 / 8.55 |
| `-strong` on `-soft` (destructive, success, warning, info) | 4.5 | `:root` | 6.97, 8.43, 8.25, 6.38 |
| input on card / background | 3 | 4.76 / 4.55 | 3.83 / 4.68 |
| ring on card / background | 3 | 11.50 / 10.99 | 5.75 / 7.02 |

### 3. Theme owner and first paint (`features/site-theme`)

- `SiteTheme.rules.ts` (pure): `SITE_THEME_STORAGE_KEY = 'abyss_theme'`, `type SiteThemeChoice = 'light' | 'dark'`, `THEME_ATTRIBUTE_BY_CHOICE = { light: 'site-light', dark: 'site-dark' }`, `DEFAULT_THEME_ATTRIBUTE` (`site-light`), `parseStoredTheme(raw: string | null): SiteThemeChoice | null` (any other value is no choice), `resolveSiteTheme(stored, prefersDark): SiteThemeChoice`, and `THEME_BOOT_SCRIPT`: one self-calling function built from those constants with `JSON.stringify` (never from input), which reads the key inside `try` (storage that throws counts as no choice), falls back to `matchMedia('(prefers-color-scheme: dark)')`, and sets `data-theme` on `document.documentElement`.
- `app/layout.tsx`: `<html lang="en" data-theme={DEFAULT_THEME_ATTRIBUTE} className={SITE_FONT_VARIABLES} suppressHydrationWarning>` and, first in `<head>`, `<script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />` only when `nonce` is not `null` (no nonce: the page paints light and the button still works after hydration). `suppressHydrationWarning` covers only the `<html>` attributes the script changes.
- `useSiteTheme(): { theme: SiteThemeChoice; toggleTheme(): void }` (client): reads the theme from the `<html>` attribute after mount; `toggleTheme` sets the attribute and stores the choice (a throwing storage keeps it for this page view only, as consent does); while no choice is stored it follows `prefers-color-scheme` changes live.
- `ThemeButton.tsx` (client): icon only, 36 px, `aria-label` the built-in word, `aria-pressed` true in the dark theme, moon icon in light and sun in dark (the icon settles at hydration; the page colours never flash). Built-in words: a new group `SITE_CONTROL_TEXT = { darkTheme: 'Dark theme', quickLinks: 'Quick links', backToTop: 'Back to top' }` next to `MOBILE_NAV_TEXT` in `configs/LastResort.constants.ts` (Q-DS7).
- `app/global-error.tsx` renders its own `<html data-theme="site-light">` (it has no layout, WEB-14).
- Theme change motion: `base.css` gives `body` a `background-color` and `color` transition of `--duration-base`, none under `prefers-reduced-motion`.

### 4. Fonts (shared with CV-B)

`libs/SiteFonts.ts` calls `Archivo`, `Space_Grotesk` and `JetBrains_Mono` from `next/font/google` at module scope, each `{ subsets: ['latin', 'latin-ext', 'vietnamese'], display: 'swap', variable: '--font-face-<display|body|mono>' }`; `preload` stays on for display and body, off for mono (small meta text only). It exports `SITE_FONT_VARIABLES` (the three `.variable` class names), put on `<html>` by the root layout. Next.js downloads the files at build time and serves them from the web origin (`font-src 'self'`, D17); no CSP change. The file is under 30 lines because Next.js needs the loader calls at module scope with literal options (code-standards §4.4 framework exception). `PageCvB.tsx` drops its three loaders and the wrapper classes (keeps `data-wide-page`); `app.css` maps `--font-cv-b-display|body|mono` to `var(--font-face-display|body|mono)`, so CV-B keeps its token names and uses the same files (ADR 0029 decision 4 point "fonts" superseded by this point only). `base.css`: `h1, h2, h3` take `font-display`.

### 5. Scroll owner (`libs/PageScroll.ts`, option D)

- `scrollPageToTop(): Promise<void>`. Under `prefers-reduced-motion: reduce`: `window.scrollTo({ top: 0, behavior: 'instant' })`, Lenis never loaded. Otherwise `await import('lenis')` (a chunk of the web origin loaded by the Next.js runtime, so `'strict-dynamic'` admits it; no `eval`, no injected `<style>`: D17 holds with no CSP change), `new Lenis({ smoothWheel: false, autoRaf: true })`, `scrollTo(0, { duration: SCROLL_TO_TOP_DURATION_S, easing: easeOutCubic, onComplete })`, `destroy()` on complete; a failed import falls back to the instant scroll. The promise resolves when the scroll ends.
- Constants in the file: `SCROLL_TO_TOP_DURATION_S = 0.8`, the easing function (question 3).
- No `lenis.css` import and no global `scroll-behavior: smooth` (the instance never stops or smooths the wheel, so the stylesheet has nothing to do).
- Which pages: the code ships with every page the root layout renders (the floating stack), but the library is fetched only on the first press of back to top, never under reduced motion.
- Dependency: `lenis` in `apps/web/package.json`, pinned to the exact latest 1.3.x at build time (the repo pins exact versions), `pnpm-lock.yaml`.
- A later code-driven scroll (an anchor jump, a "next section" button) adds `scrollPageTo(target)` next to `scrollPageToTop` in the same file; no component calls `window.scrollTo` or `scrollIntoView` for it (web RULES "Site theme (WEB-14)" 5).

### 6. Header restyle (PS-16)

- `components/layouts/SiteBrand.tsx` (new, no `'use client'`): `SiteBrand({ appName, iconSrc, id? })` the home link (PS-11 icon in a 36 px `rounded-control` square, app name in `font-display`, bold, truncated); exports `SITE_HOME_LINK_ID`, set on the header's brand only (back to top moves the focus there). The footer reuses it without the id.
- `SiteHeader.tsx`: sticky, 64 px (`h-16`), `bg-header` with `backdrop-blur-md` under `supports-[backdrop-filter]`, solid `bg-card` without it and under the custom variant `reduced-transparency` (`@custom-variant` in `app.css` for `@media (prefers-reduced-transparency: reduce)`), `border-b border-border`; actions in the order of PS-16: `ThemeButton`, `AccountMenu`, then below `md` `MobileNavDrawer`.
- `SiteNav.tsx`: the entries in one `bg-muted border-border rounded-full` group; each entry a `rounded-full` pill; the active pill `bg-nav-active text-nav-active-foreground font-semibold shadow-card`; the sub list panel `bg-card border-border rounded-surface shadow-raised`. Behaviour and `NavActive.rules` unchanged.
- `MobileNavDrawer.tsx`: same fills, borders and pill shapes; its two inline `svg` move to `SiteIcon`. `AccountMenu.tsx`: the outlined `secondary` button with a decorative `user` icon before its text.

### 7. `module-footer` single type and the footer (PS-3, PS-17)

`content/schemas/module-footer/schema.json` (the GraphQL names follow the engine, as `Header_Nav`):

```json
{
  "slug": "module-footer", "displayName": "Site Footer", "kind": "single", "draftAndPublish": true,
  "fields": [
    { "name": "description", "type": "text", "width": "full" },
    { "name": "linksTitle", "displayName": "Links Title", "type": "text", "width": "1/2" },
    { "name": "copyright", "type": "text", "width": "1/2" },
    { "name": "links", "type": "component", "component": "link", "repeatable": true, "titleField": "label",
      "fields": [
        { "name": "label", "type": "text", "width": "1/2" },
        { "name": "url", "type": "text", "width": "1/2" } ] }
  ]
}
```

GraphQL `moduleFooter: ModuleFooter` with `ModuleFooter { description, linksTitle, copyright: String; links: [ModuleFooter_Link!] }`, `ModuleFooter_Link { label, url: String }`; one additive generated migration (`0033_content.sql`, `snapshot.json`, `schema.graphql`), no data step, read with `APP_API_TOKEN` (no permission row). The engine has no item-count limit (context 5), so "at most 8 entries" (PS-3) is held by the web: `FOOTER_LINKS_MAX = 8` shown links, the rest ignored (question 4).

`features/site-footer`:
- `ModuleFooter.graphql.ts`: `MODULE_FOOTER_QUERY` (`query ModuleFooter { footerText: moduleFooter { description linksTitle copyright links { label url } } }`), the types `ModuleFooterText` and `FooterLink`, `FOOTER_LINKS_MAX`, and `shownFooterLinks(text): ShownFooterLink[]` (`{ label, url, isMail, isExternal }`; non-empty label, `isSafeLinkTarget` of `utils/SafeLinkTarget.rules.ts` (D28 point 4), stored order, at most 8).
- `ModuleFooter.server.ts`: `loadModuleFooter(): Promise<ModuleFooterText | null>`, React `cache` per render, mock key `module-footer` (WEB-5), `null` on a `WebApiError` (as `loadModuleConsent`). Mock `apis/server/graphql/mocks/ModuleFooter.mock.ts` (`MODULE_FOOTER_MOCK`, plain English, placeholder links only), which the smoke seed imports (`scripts/smoke/SeedContent.mjs`).
- `components/layouts/SiteFooter.tsx` (server, loads its own data as `SiteHeader` does: `loadModuleFooter()` and the cached `loadSiteHeader()`): `<footer>` (`contentinfo`), `bg-card border-t border-border`, `print:hidden`, content `max-w-5xl`, from `md` a 12-column grid (brand block 8, links column 4), `{year}` filled by `formatText` of `utils/TextTemplate.rules.ts`; external links `rel="noopener noreferrer"`, same tab; `SiteIcon` `envelope` for `mailto:`, `link` otherwise.
- `app/layout.tsx`: the wrapper becomes `flex min-h-dvh flex-col`, `main` takes `w-full flex-1`, `SiteFooter` follows `main` inside the wrapper (sits at the bottom on a short page).

### 8. Floating buttons (PS-18)

`components/layouts/FloatingButtons.tsx` (client), rendered by the root layout after the wrapper with `links={shownFooterLinks(await loadModuleFooter())}` (same cached read):
- Stack `fixed bottom-6 right-6 z-30 print:hidden`, buttons 44 px `rounded-full shadow-raised` (z-30 sits under the header `z-40`, the drawer and dialogs `z-50`).
- Quick links: form-commons `DropdownMenu` with `modal={false}` (Escape, outside click, focus return, `aria-haspopup` and `aria-expanded` come from Radix), trigger `primary`, named `SITE_CONTROL_TEXT.quickLinks`, `plus` icon turned 45 degrees while open (`motion-reduce:` no turn); items are the shown links. No links: no trigger.
- Back to top: outlined `secondary` round button named `SITE_CONTROL_TEXT.backToTop`; shown when `scrollY` is above `window.innerHeight`, read in a passive scroll listener throttled by `requestAnimationFrame`; hidden with `inert`, `opacity-0` and `pointer-events-none` (out of the tab order and the accessibility tree), fade of `--duration-base`, none under reduced motion. On press: `await scrollPageToTop()`, then focus `#SITE_HOME_LINK_ID`.
- Above the consent banner: `ConsentGate.tsx` puts `CONSENT_BANNER_ATTRIBUTE` (exported from that file, `data-consent-banner`) on its region; `FloatingButtons` watches that element (a `MutationObserver` on `body` for its arrival and removal, a `ResizeObserver` for its height) and, while it overlaps the stack horizontally, lifts the stack to the banner's top plus the 24 px gap. The consent module stays the owner of the banner; it only names it.

### 9. Icons

`components/SiteIcon.tsx`: `SiteIcon({ name, className })` renders one inline `svg` (`aria-hidden="true"`, `focusable="false"`, `stroke="currentColor"`) from `SITE_ICON_PATHS: Record<SiteIconName, ...>` (Heroicons outline, the set of the mockup and of CV-B): `moon`, `sun`, `user`, `menu`, `close`, `chevronDown`, `envelope`, `link`, `plus`, `arrowUp`. CV-B keeps its own `CvBIcon` (page-local, ADR 0029 decision 5).

### 10. Extension path

- A new semantic token: one line in `:root`, the site block and, if it differs in dark, the dark block; one Tailwind name in `theme.css`.
- A third site theme (out of scope today): one `[data-theme]` block and one entry in `THEME_ATTRIBUTE_BY_CHOICE`; the boot script and the hook follow the map.
- A new footer field: one schema field (additive migration), the query, the type, the mock and its place in `SiteFooter`.
- A new floating button: one child in `FloatingButtons` and one built-in word or content field.
- A new icon: one `SITE_ICON_PATHS` entry. A new code-driven scroll: one function in `libs/PageScroll.ts`.

### 11. File map (code-standards §4.4, §4.5; groups are proposals for the PLAN; tests after sources)

| Group | Module | Files |
|---|---|---|
| Tokens | form-commons styles | `packages/form-commons/src/styles/tokens.css`, `theme.css`, `packages/form-commons/README.md` (themes line), `docs/modules/form-commons/ui.md` |
| Fonts | web libs, styles, cv-type-b | `apps/web/src/libs/SiteFonts.ts` (new), `src/assets/styles/app.css`, `src/assets/styles/base.css`, `src/views/cv-type-b/PageCvB.tsx`, `PageCvB.test.tsx`, `src/app/layout.tsx` |
| Theme owner | web `features/site-theme` (new), configs, app | `SiteTheme.rules.ts`, `useSiteTheme.ts`, `ThemeButton.tsx` (new), `configs/LastResort.constants.ts`, `app/layout.tsx`, `app/global-error.tsx`; tests `SiteTheme.rules.test.ts` (the boot script run in jsdom for none, `light`, `dark`, an unknown value, a throwing storage, each device setting), `useSiteTheme.test.ts`, `ThemeButton.test.tsx`, `layout.test.tsx`, `global-error.test.tsx`; `docs/modules/web/site-theme.md` (`module-index --new`) |
| Footer type | cms-api content | `apps/cms-api/content/schemas/module-footer/schema.json` (new), `content/migrations/0033_content.sql` (generated), `snapshot.json`, `content/schema.graphql`, `ContentMigrations.integration.spec.ts`, `ContentRepository.integration.spec.ts`, `docs/modules/content-schema.md`, `docs/apps/cms-api/patch-cms-api-unreleased.md` |
| Footer data | web `features/site-footer` (new), mocks; smoke | `ModuleFooter.graphql.ts`, `ModuleFooter.server.ts` (new) and their tests, `apis/server/graphql/mocks/ModuleFooter.mock.ts` (new), `docs/modules/web/site-footer.md` (`--new`); `scripts/smoke/SeedContent.mjs` (core-builder) |
| Icons and header | web components | `components/SiteIcon.tsx`, `components/layouts/SiteBrand.tsx` (new), `SiteHeader.tsx`, `SiteNav.tsx`, `MobileNavDrawer.tsx`, `AccountMenu.tsx` and their tests, `docs/modules/web/site-header.md` |
| Footer | web components, app | `components/layouts/SiteFooter.tsx` (new) and test, `app/layout.tsx` |
| Floating buttons | web libs, components, consent, app | `libs/PageScroll.ts` (new) and test, `components/layouts/FloatingButtons.tsx` (new) and test, `features/consent/ConsentGate.tsx` (attribute only), `app/layout.tsx`, `apps/web/package.json`, `pnpm-lock.yaml`, `docs/modules/web/consent.md` |
| Guard | web | `apps/web/src/ColorLiterals.architecture.test.ts` (new): no hex, palette colour class or `dark:` variant in `src/**/*.tsx` outside `views/cv` and `views/cv-type-b` |

No group passes 6 source files except "Theme owner" (3 new files plus 3 one-line wiring edits); `app/layout.tsx` is touched by four groups, so those tasks build in sequence.

## How it is checked

- Tier 1: the boot script and `parseStoredTheme` / `resolveSiteTheme` per stored value and device setting; `ThemeButton` name, pressed state and icon; `shownFooterLinks` (empty label, unsafe URL, cap 8, mail and external flags); `SiteFooter` parts left out per empty field, `{year}`, fallbacks; `FloatingButtons` (no links no trigger, menu rules, back to top `inert` until scrolled, focus to `SITE_HOME_LINK_ID`, lift above a banner); `scrollPageToTop` (reduced motion: no import; import failure: instant scroll); the colour-literal guard; the content migration specs.
- Tier 2 (dev stack): WEB-14, PS-16, PS-17, PS-18 "Check" lines; the scroll is visibly animated and a wheel during it is not blocked.
- Tier 3: the page CSP is byte for byte the D17 policy (no new source); the boot script runs by its nonce (no CSP violation in the console); fonts answer from the web origin.

## Consequences

- One shared token file now carries three themes; a new semantic token needs up to three values (D23 rule unchanged).
- Every page loads the three faces (Q-DS3 trade-off); mono is not preloaded.
- `lenis` is a new runtime dependency of the web, fetched only on a back-to-top press.
- The theme button's icon may change at hydration in the dark theme; the page colours do not.
- ADR 0029 decision 4 is superseded only in where the CV-B fonts load (`libs/SiteFonts.ts`, `--font-face-*`); its tokens stay.

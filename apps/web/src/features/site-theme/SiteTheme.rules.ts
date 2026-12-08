export type SiteThemeChoice = 'light' | 'dark';

/** Where the visitor's theme choice is kept in the browser. */
export const SITE_THEME_STORAGE_KEY = 'abyss_theme';

/** The `data-theme` value on `<html>` for each choice (form-commons `tokens.css`). */
export const THEME_ATTRIBUTE_BY_CHOICE: Record<SiteThemeChoice, string> = {
  light: 'site-light',
  dark: 'site-dark',
};

/** What the server renders; the boot script switches it before the first paint. */
export const DEFAULT_THEME_ATTRIBUTE = THEME_ATTRIBUTE_BY_CHOICE.light;

export const DARK_SCHEME_QUERY = '(prefers-color-scheme: dark)';

/** The stored choice, or `null` for no value or any other value. */
export function parseStoredTheme(raw: string | null): SiteThemeChoice | null {
  return raw === 'light' || raw === 'dark' ? raw : null;
}

/** A stored choice wins; without one the device setting decides. */
export function resolveSiteTheme(
  stored: SiteThemeChoice | null,
  prefersDark: boolean,
): SiteThemeChoice {
  return stored ?? (prefersDark ? 'dark' : 'light');
}

/**
 * The inline script of the first paint. Built only from the constants above with `JSON.stringify`
 * (never from input); storage that throws counts as no choice.
 */
export const THEME_BOOT_SCRIPT = `(function(){var map=${JSON.stringify(THEME_ATTRIBUTE_BY_CHOICE)};var stored=null;try{stored=window.localStorage.getItem(${JSON.stringify(SITE_THEME_STORAGE_KEY)})}catch(e){}var choice=stored==='light'||stored==='dark'?stored:(window.matchMedia&&window.matchMedia(${JSON.stringify(DARK_SCHEME_QUERY)}).matches?'dark':'light');document.documentElement.setAttribute('data-theme',map[choice])})();`;

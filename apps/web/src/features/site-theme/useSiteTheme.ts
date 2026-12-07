'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';

import {
  DARK_SCHEME_QUERY,
  parseStoredTheme,
  resolveSiteTheme,
  SITE_THEME_STORAGE_KEY,
  THEME_ATTRIBUTE_BY_CHOICE,
  type SiteThemeChoice,
} from './SiteTheme.rules';

function readStoredTheme(): SiteThemeChoice | null {
  try {
    return parseStoredTheme(window.localStorage.getItem(SITE_THEME_STORAGE_KEY));
  } catch {
    return null;
  }
}

function readAppliedTheme(): SiteThemeChoice {
  const attribute = document.documentElement.getAttribute('data-theme');
  return attribute === THEME_ATTRIBUTE_BY_CHOICE.dark ? 'dark' : 'light';
}

function subscribeToAppliedTheme(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

function readServerTheme(): SiteThemeChoice {
  return 'light';
}

function applyTheme(theme: SiteThemeChoice): void {
  document.documentElement.setAttribute('data-theme', THEME_ATTRIBUTE_BY_CHOICE[theme]);
}

/**
 * The page's site theme. The theme is read from `<html>` after mount (the boot script set it before the
 * first paint, and the hook applies the same choice on mount for a render the script skipped). `toggleTheme` sets it and stores the choice; a storage that throws keeps it for this page
 * view only. While no choice is stored, a device setting change is followed live.
 */
export function useSiteTheme(): { theme: SiteThemeChoice; toggleTheme: () => void } {
  const theme = useSyncExternalStore(subscribeToAppliedTheme, readAppliedTheme, readServerTheme);

  useEffect(() => {
    const query = window.matchMedia?.(DARK_SCHEME_QUERY);
    // The boot script does not run on every render (a not-found page is rendered again on the client).
    applyTheme(resolveSiteTheme(readStoredTheme(), query?.matches ?? false));
    if (!query) return undefined;
    const followDevice = (event: MediaQueryListEvent) => {
      if (readStoredTheme() === null) applyTheme(resolveSiteTheme(null, event.matches));
    };
    query.addEventListener('change', followDevice);
    return () => query.removeEventListener('change', followDevice);
  }, []);

  const toggleTheme = useCallback(() => {
    const next: SiteThemeChoice = readAppliedTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try {
      window.localStorage.setItem(SITE_THEME_STORAGE_KEY, next);
    } catch {
      // Storage is unavailable (private mode): the choice holds for this page view only.
    }
  }, []);

  return { theme, toggleTheme };
}

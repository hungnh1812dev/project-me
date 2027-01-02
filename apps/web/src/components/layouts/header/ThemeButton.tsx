'use client';

import { SiteIcon } from '@/components/SiteIcon';
import { SITE_CONTROL_TEXT } from '@/config/fallback/LastResort.constants';
import { useSiteTheme } from '@/features/site-theme/useSiteTheme';

/** Icon-only light/dark switch: moon in light, sun in dark; pressed in the dark theme. */
export function ThemeButton() {
  const { theme, toggleTheme } = useSiteTheme();
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      aria-label={SITE_CONTROL_TEXT.darkTheme}
      aria-pressed={isDark}
      onClick={toggleTheme}
      className="text-foreground hover:bg-muted focus-visible:ring-ring rounded-item inline-flex size-9 shrink-0 cursor-pointer items-center justify-center transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none motion-reduce:transition-none"
    >
      <SiteIcon name={isDark ? 'sun' : 'moon'} className="size-5" />
    </button>
  );
}

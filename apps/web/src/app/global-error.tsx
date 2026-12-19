'use client';

import { LAST_RESORT_TEXT } from '@/config/fallback/LastResort.constants';
import { DEFAULT_THEME_ATTRIBUTE } from '@/features/site-theme/SiteTheme.rules';

/**
 * Replaces the whole document when the root layout itself fails, so the shell
 * text cannot be loaded here: it shows the built-in last-resort text.
 */
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en" data-theme={DEFAULT_THEME_ATTRIBUTE}>
      <body>
        <main role="alert" style={{ padding: '2rem', fontFamily: 'system-ui, sans-serif' }}>
          <h1>{LAST_RESORT_TEXT.errorTitle}</h1>
          <p>{LAST_RESORT_TEXT.errorDescription}</p>
          <button type="button" onClick={() => retry()}>
            {LAST_RESORT_TEXT.errorRetry}
          </button>
        </main>
      </body>
    </html>
  );
}

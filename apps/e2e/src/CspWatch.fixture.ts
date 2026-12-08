import { expect, type Page } from '@playwright/test';

import { e2eEnv } from './E2e.env';

declare global {
  interface Window {
    /** Filled by the init script below; one line per reported CSP violation. */
    cspViolations: string[];
  }
}

const CSP_CONSOLE_PATTERN = /content security policy|unsafe-eval/i;

const DEV_SERVER_INLINE_STYLE_PATTERN = /^Applying inline style violates .*style-src/i;
const DEV_SERVER_INLINE_STYLE_EVENT_PATTERN = /^style-src(-elem|-attr)? inline /;

/**
 * The Next dev server injects styles without the nonce, so the dev stack logs
 * inline-style CSP errors the production build does not. Ignored only on the
 * dev stack; the full stack stays strict.
 */
export function isCspConsoleProblem(text: string): boolean {
  if (!CSP_CONSOLE_PATTERN.test(text)) return false;
  return !(e2eEnv.isDevStack && DEV_SERVER_INLINE_STYLE_PATTERN.test(text));
}

/**
 * Records CSP violations of the page: `securitypolicyviolation` events (init
 * script, so it survives reloads and navigations) and CSP console errors.
 */
export async function watchCsp(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    window.cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.cspViolations.push(`${event.violatedDirective} ${event.blockedURI} ${event.sample}`);
    });
  });
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (isCspConsoleProblem(message.text())) {
      consoleErrors.push(message.text());
    }
  });
  return async () => {
    const events = await page.evaluate(() => window.cspViolations);
    const reported = events.filter(
      (event) => !(e2eEnv.isDevStack && DEV_SERVER_INLINE_STYLE_EVENT_PATTERN.test(event)),
    );
    return [...reported, ...consoleErrors];
  };
}

export async function expectNoViolation(
  read: () => Promise<string[]>,
  where: string,
): Promise<void> {
  expect(await read(), `CSP violations on ${where}`).toEqual([]);
}

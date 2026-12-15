import { expect, test, type Page } from '@playwright/test';

import { e2eEnv } from '../src/E2e.env';

const THEME_STORAGE_KEY = 'abyss_theme';
const THEME_ATTRIBUTE = 'data-theme';
const LIGHT_ATTRIBUTE = 'site-light';
const DARK_ATTRIBUTE = 'site-dark';
const WIDTHS = [320, 375, 768, 1280];
const VIEWPORT_HEIGHT = 800;
const MAX_TRANSITION_SECONDS = 0.2;
const THEME_BUTTON_NAME = /theme/i;
const ACCOUNT_BUTTON_NAME = /sign in/i;
const CONSENT_TABS = 2;
const HEADER_TABS = 10;
const STATUS_PATH = '/status';
const MISSING_PATH = '/e2e-no-such-page';

/** Next dev mode applies inline styles the web CSP refuses, on every page (not from the site); the production build does not. */
const DEV_INLINE_STYLE_CSP_NOISE =
  'Applying inline style violates the following Content Security Policy';

const readAttribute = (page: Page): Promise<string | null> =>
  page.locator('html').getAttribute(THEME_ATTRIBUTE);

const readBackground = (page: Page): Promise<string> =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

/** apps/web site theme: first paint, switch, header at four widths in both themes, motion and print. */
test.describe(
  'site theme and header',
  { tag: ['@web', '@public-site', '@group-site-header'] },
  () => {
    test.describe('device setting and stored choice', () => {
      test.use({ colorScheme: 'dark' });

      test('no stored choice follows the device; a junk value falls back to it', async ({
        page,
      }) => {
        await page.goto(e2eEnv.webUrl);
        expect(await readAttribute(page)).toBe(DARK_ATTRIBUTE);

        await page.evaluate((key) => window.localStorage.setItem(key, 'purple'), THEME_STORAGE_KEY);
        await page.reload();
        expect(await readAttribute(page)).toBe(DARK_ATTRIBUTE);
      });

      test('the button switches the theme and the choice survives a reload', async ({ page }) => {
        await page.goto(e2eEnv.webUrl);
        const button = page.getByRole('button', { name: THEME_BUTTON_NAME });
        await expect(button).toHaveAttribute('aria-pressed', 'true');
        const darkBackground = await readBackground(page);

        await button.click();
        await expect.poll(() => readAttribute(page)).toBe(LIGHT_ATTRIBUTE);
        await expect(button).toHaveAttribute('aria-pressed', 'false');
        expect(await readBackground(page)).not.toBe(darkBackground);
        expect(
          await page.evaluate((key) => window.localStorage.getItem(key), THEME_STORAGE_KEY),
        ).toBe('light');

        await page.reload();
        expect(await readAttribute(page)).toBe(LIGHT_ATTRIBUTE);
      });

      test('the stored theme is set before the app scripts run (no flash)', async ({ page }) => {
        await page.addInitScript(
          (key) => window.localStorage.setItem(key, 'light'),
          THEME_STORAGE_KEY,
        );
        await page.addInitScript((attribute) => {
          const observer = new MutationObserver(() => {
            const value = document.documentElement.getAttribute(attribute);
            if (value) {
              (window as unknown as { __firstTheme: string }).__firstTheme = value;
              observer.disconnect();
            }
          });
          observer.observe(document, { attributes: true, subtree: true });
        }, THEME_ATTRIBUTE);
        await page.goto(e2eEnv.webUrl);
        expect(
          await page.evaluate(() => (window as unknown as { __firstTheme: string }).__firstTheme),
        ).toBe(LIGHT_ATTRIBUTE);
      });
    });

    test.describe('device light', () => {
      test.use({ colorScheme: 'light' });

      test('no stored choice follows a light device', async ({ page }) => {
        await page.goto(e2eEnv.webUrl);
        expect(await readAttribute(page)).toBe(LIGHT_ATTRIBUTE);
      });
    });

    for (const theme of ['light', 'dark'] as const) {
      for (const width of WIDTHS) {
        test(`header at ${width}px in the ${theme} theme has no overflow and a focus ring`, async ({
          page,
        }) => {
          await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
          await page.addInitScript(({ key, value }) => window.localStorage.setItem(key, value), {
            key: THEME_STORAGE_KEY,
            value: theme,
          });
          const consoleErrors: string[] = [];
          page.on('console', (message) => {
            if (message.type() === 'error' && !message.text().includes(DEV_INLINE_STYLE_CSP_NOISE))
              consoleErrors.push(message.text());
          });
          await page.goto(`${e2eEnv.webUrl}${STATUS_PATH}`);

          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          );
          expect(overflow).toBeLessThanOrEqual(0);
          await expect(page.getByRole('button', { name: THEME_BUTTON_NAME })).toBeVisible();

          await page.keyboard.press('Tab');
          const ring = await page.evaluate(() => {
            const style = getComputedStyle(document.activeElement as Element);
            return {
              outline: style.outlineStyle,
              outlineWidth: style.outlineWidth,
              shadow: style.boxShadow,
            };
          });
          const hasRing =
            (ring.outline !== 'none' && ring.outlineWidth !== '0px') || ring.shadow !== 'none';
          expect(hasRing).toBe(true);
          expect(consoleErrors).toEqual([]);
        });
      }
    }

    test('keyboard order at desktop is brand, entries, theme button, account', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: VIEWPORT_HEIGHT });
      await page.goto(e2eEnv.webUrl);
      await expect(page.getByRole('button', { name: ACCOUNT_BUTTON_NAME })).toBeVisible();
      const order: string[] = [];
      for (let step = 0; step < CONSENT_TABS + HEADER_TABS; step += 1) {
        await page.keyboard.press('Tab');
        order.push(
          await page.evaluate(() => {
            const element = document.activeElement as HTMLElement;
            return `${element.tagName}:${element.getAttribute('aria-label') ?? element.textContent?.trim() ?? ''}`;
          }),
        );
      }
      const brandIndex = order.findIndex((entry) => entry.startsWith('A:'));
      const themeIndex = order.findIndex((entry) => THEME_BUTTON_NAME.test(entry));
      expect(brandIndex).toBeGreaterThanOrEqual(0);
      expect(themeIndex).toBeGreaterThan(brandIndex + 1);
      expect(order.slice(brandIndex, themeIndex).every((entry) => entry.startsWith('A:'))).toBe(
        true,
      );
      expect(order[themeIndex + 1]).toMatch(ACCOUNT_BUTTON_NAME);
    });

    test('transitions stay within 200 ms and are off under reduced motion', async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: VIEWPORT_HEIGHT });
      await page.goto(e2eEnv.webUrl);
      const longest = (): Promise<number> =>
        page.evaluate(() => {
          const toSeconds = (value: string) =>
            value
              .split(',')
              .map((part) => (part.includes('ms') ? parseFloat(part) / 1000 : parseFloat(part)));
          return Math.max(
            0,
            ...[...document.querySelectorAll('header a, header button')].flatMap((element) => {
              const style = getComputedStyle(element);
              return style.transitionProperty === 'none'
                ? [0]
                : toSeconds(style.transitionDuration);
            }),
          );
        });
      expect(await longest()).toBeLessThanOrEqual(MAX_TRANSITION_SECONDS);

      await page.emulateMedia({ reducedMotion: 'reduce' });
      expect(await longest()).toBeLessThanOrEqual(0.001);
    });

    test('the header drops its blur under reduced transparency', async ({ page, context }) => {
      await page.setViewportSize({ width: 1280, height: VIEWPORT_HEIGHT });
      await page.goto(e2eEnv.webUrl);
      const session = await context.newCDPSession(page);
      await session.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
      });
      const filters = await page.evaluate(() =>
        [...document.querySelectorAll('header, header *')].map((element) => {
          const style = getComputedStyle(element);
          return `${style.backdropFilter}|${style.getPropertyValue('-webkit-backdrop-filter')}`;
        }),
      );
      expect(filters.every((value) => !value.replace(/none/g, '').replace('|', '').trim())).toBe(
        true,
      );
    });

    test('pages follow the theme; print stays light in the dark theme', async ({ page }) => {
      await page.addInitScript(
        (key) => window.localStorage.setItem(key, 'dark'),
        THEME_STORAGE_KEY,
      );
      for (const path of ['/', STATUS_PATH]) {
        await page.goto(`${e2eEnv.webUrl}${path}`);
        expect(await readAttribute(page)).toBe(DARK_ATTRIBUTE);
      }
      const screenBackground = await readBackground(page);
      await page.emulateMedia({ media: 'print' });
      expect(await readBackground(page)).not.toBe(screenBackground);
    });

    test('the not-found page follows the stored theme', async ({ page }) => {
      await page.addInitScript(
        (key) => window.localStorage.setItem(key, 'dark'),
        THEME_STORAGE_KEY,
      );
      await page.goto(`${e2eEnv.webUrl}${MISSING_PATH}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await readAttribute(page)).toBe(DARK_ATTRIBUTE);
    });
  },
);

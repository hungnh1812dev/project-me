import { expect, test } from '@playwright/test';

import { e2eEnv } from '../src/E2e.env';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const QUICK_LINKS_NAME = 'Quick links';
const BANNER_SELECTOR = '[data-consent-banner]';
const VIEWPORT_HEIGHT_PX = 700;
const WIDTHS_PX = [320, 375, 768, 1280] as const;
const THEMES = ['light', 'dark'] as const;

test.describe('site layout with the consent banner open', { tag: ['@web', '@public-site'] }, () => {
  for (const theme of THEMES) {
    for (const width of WIDTHS_PX) {
      test(`${width}px ${theme}: banner is the first tab stop, stack above it, no overflow`, async ({
        page,
      }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.setViewportSize({ width, height: VIEWPORT_HEIGHT_PX });
        await page.goto(e2eEnv.webUrl);
        const headers = (await page.request.get(e2eEnv.webUrl)).headers();
        test.skip(
          !(headers['content-security-policy'] ?? '').includes('googletagmanager'),
          'the stack has no WEB_GTM_ID, so the web shows no consent banner',
        );
        const banner = page.locator(BANNER_SELECTOR);
        await expect(banner).toBeVisible();

        await page.keyboard.press('Tab');
        await expect(banner.locator(':focus')).toHaveCount(1);

        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);

        const bannerBox = await banner.boundingBox();
        const stackBox = await page.getByRole('button', { name: QUICK_LINKS_NAME }).boundingBox();
        expect(bannerBox).not.toBeNull();
        expect(stackBox).not.toBeNull();
        const isHorizontallyApart =
          (stackBox?.x ?? 0) >= (bannerBox?.x ?? 0) + (bannerBox?.width ?? 0) ||
          (stackBox?.x ?? 0) + (stackBox?.width ?? 0) <= (bannerBox?.x ?? 0);
        const isAbove = (stackBox?.y ?? 0) + (stackBox?.height ?? 0) <= (bannerBox?.y ?? 0);
        expect(isHorizontallyApart || isAbove).toBe(true);
      });
    }
  }
});

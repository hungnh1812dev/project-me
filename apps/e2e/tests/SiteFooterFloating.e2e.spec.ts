import { expect, test, type Locator, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { WEB_COPY } from '../src/Apps.contract';
import { commonTextValues, cvBPayload } from '../src/CvPrint.fixture';
import { HTTP, PAGE_CV_B_SLUG, PROFILE_SLUG } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { openWebAsOwner, ownerApiToken } from '../src/Session.fixture';

const CV_COMMON_TEXT_SLUG = 'cv-common-text';
const QUICK_LINKS_NAME = 'Quick links';
const BACK_TO_TOP_NAME = 'Back to top';
const HOME_LINK = '#site-home-link';
const ROUND_BUTTON_PX = 44;
const STACK_EDGE_PX = 24;
const SHORT_VIEWPORT = { width: 1280, height: 300 };
const DESKTOP_VIEWPORT = { width: 1280, height: 800 };
const NARROW_VIEWPORT = { width: 375, height: 800 };
const SCROLL_PAST_VIEWPORT_PX = 450;
const SUBPIXEL_PX = 1;

const footerOf = (page: Page): Locator => page.getByRole('contentinfo');
const quickLinksButton = (page: Page): Locator =>
  page.getByRole('button', { name: QUICK_LINKS_NAME });
const backToTopButton = (page: Page): Locator =>
  page.locator(`button[aria-label="${BACK_TO_TOP_NAME}"]`);
/** While hidden the button sits under an `inert` ancestor: out of the tab order and the accessibility tree. */
const inertAncestor = (button: Locator): Locator =>
  button.locator('xpath=ancestor-or-self::*[@inert]');

/** The mock footer text (the dev stack falls back to it; the smoke seed publishes the same text). */
async function expectFooterParts(page: Page): Promise<void> {
  const footer = footerOf(page);
  const copy = WEB_COPY.footer;
  await expect(footer).toBeVisible();
  await expect(footer.locator(`a${HOME_LINK}, a[href="/"]`).first()).toBeVisible();
  await expect(footer.getByText(copy.description)).toBeVisible();
  await expect(footer.getByRole('heading', { name: copy.linksTitle })).toBeVisible();
  await expect(
    footer.getByText(copy.copyright.replace('{year}', String(new Date().getFullYear()))),
  ).toBeVisible();
  for (const link of copy.links) {
    const anchor = footer.getByRole('link', { name: link.label });
    await expect(anchor).toHaveAttribute('href', link.url);
    await expect(anchor.locator('svg')).toHaveCount(1);
    const isExternal = /^https?:\/\//i.test(link.url);
    if (isExternal) await expect(anchor).toHaveAttribute('rel', 'noopener noreferrer');
    else await expect(anchor).not.toHaveAttribute('rel', /.+/);
    await expect(anchor).not.toHaveAttribute('target', /.+/);
    const box = await anchor.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(ROUND_BUTTON_PX - SUBPIXEL_PX);
  }
}

async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/**
 * Site footer and floating buttons (PS-17, PS-18) on the public pages, and on a CV page for the
 * print and narrow-screen rules. The footer text is the mock text: the dev stack falls back to it
 * and the smoke seed publishes it. The spec creates and removes its own CV-B documents.
 */
test.describe(
  'site footer and floating buttons',
  { tag: ['@web', '@public-site', '@group-published-cv'] },
  () => {
    test.describe.configure({ mode: 'serial', retries: 0 });

    const created: [string, string][] = [];
    let ownerToken = '';
    let cvId = '';
    const ownerHeaders = () => ({ authorization: `Bearer ${ownerToken}` });

    test.beforeAll(async ({ request }) => {
      ownerToken = await ownerApiToken(request);
      const publish = async (slug: string, data: object): Promise<string> => {
        const response = await request.post(apiUrl(API_PATHS.documents(slug)), {
          headers: ownerHeaders(),
          data,
        });
        expect(response.status()).toBe(HTTP.CREATED);
        const draft = (await response.json()) as { documentId: string; version: number };
        created.push([slug, draft.documentId]);
        const published = await request.post(
          apiUrl(API_PATHS.documentPublish(slug, draft.documentId)),
          { headers: ownerHeaders(), data: { expectedVersion: draft.version } },
        );
        expect(published.ok()).toBe(true);
        return draft.documentId;
      };
      await publish(CV_COMMON_TEXT_SLUG, { values: commonTextValues() });
      await publish(PROFILE_SLUG, {
        values: {
          name: 'E2E Footer Profile',
          phone: '+10000000000',
          email: 'e2e-footer@example.com',
          linkedin: 'https://example.com/in/e2e-footer',
        },
      });
      cvId = await publish(
        PAGE_CV_B_SLUG,
        cvBPayload('E2E Footer CV', 'E2E Frontend Developer', 'E2E Footer Co'),
      );
    });

    test.afterAll(async ({ request }) => {
      for (const [slug, documentId] of created) {
        const removed = await request.delete(apiUrl(API_PATHS.document(slug, documentId)), {
          headers: ownerHeaders(),
        });
        expect(removed.status()).toBe(HTTP.NO_CONTENT);
      }
    });

    for (const viewport of [DESKTOP_VIEWPORT, NARROW_VIEWPORT]) {
      test(`the footer parts and links on / and /status at ${viewport.width}px`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        for (const path of ['/', '/status']) {
          await page.goto(`${e2eEnv.webUrl}${path}`);
          await expectFooterParts(page);
          await expectNoHorizontalScroll(page);
        }
      });
    }

    test('the footer follows the page content and never floats above the viewport bottom', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP_VIEWPORT);
      await page.goto(e2eEnv.webUrl);
      const gap = await footerOf(page).evaluate(
        (element) => window.innerHeight - element.getBoundingClientRect().bottom,
      );
      expect(gap).toBeLessThanOrEqual(SUBPIXEL_PX);
    });

    test('the quick-links menu opens by keyboard, lists the footer links and closes', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP_VIEWPORT);
      await page.goto(`${e2eEnv.webUrl}/status`);
      const trigger = quickLinksButton(page);
      await expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
      await expect(trigger).toHaveAttribute('aria-expanded', 'false');

      await trigger.focus();
      await page.keyboard.press('Enter');
      await expect(trigger).toHaveAttribute('aria-expanded', 'true');
      const items = page.getByRole('menuitem');
      await expect(items).toHaveCount(WEB_COPY.footer.links.length);
      for (const [index, link] of WEB_COPY.footer.links.entries()) {
        await expect(items.nth(index)).toHaveText(link.label);
        await expect(items.nth(index)).toHaveAttribute('href', link.url);
      }
      // The turn is a transition: poll until it settles.
      await expect
        .poll(() => trigger.locator('svg').evaluate((icon) => getComputedStyle(icon).rotate))
        .toBe('45deg');

      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
      await expect(trigger).toBeFocused();

      await trigger.click();
      await expect(page.getByRole('menu')).toBeVisible();
      await page.getByRole('heading', { level: 1 }).click();
      await expect(page.getByRole('menu')).toHaveCount(0);
    });

    test('back to top is out of the page until one viewport is scrolled, then returns focus to the home link', async ({
      page,
    }) => {
      await page.setViewportSize(SHORT_VIEWPORT);
      await page.goto(`${e2eEnv.webUrl}/status`);
      await expect(quickLinksButton(page)).toBeVisible();
      await expect(inertAncestor(backToTopButton(page))).toHaveCount(1);

      await page.evaluate((top) => window.scrollTo(0, top), SCROLL_PAST_VIEWPORT_PX);
      const button = backToTopButton(page);
      await expect(inertAncestor(button)).toHaveCount(0);
      await expect(button).toBeVisible();
      const box = await button.boundingBox();
      expect(box?.width).toBe(ROUND_BUTTON_PX);
      expect(SHORT_VIEWPORT.height - ((box?.y ?? 0) + (box?.height ?? 0))).toBeCloseTo(
        STACK_EDGE_PX,
        0,
      );

      await button.click();
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
      await expect(page.locator(HOME_LINK)).toBeFocused();
      await expect(inertAncestor(backToTopButton(page))).toHaveCount(1);
    });

    for (const { reducedMotion, expectChunk } of [
      { reducedMotion: 'no-preference', expectChunk: true },
      { reducedMotion: 'reduce', expectChunk: false },
    ] as const) {
      test(`the scroll library chunk loads only on a back to top press, never under reduced motion (${reducedMotion})`, async ({
        page,
      }) => {
        const scriptRequests: string[] = [];
        page.on('request', (request) => {
          if (request.resourceType() === 'script') scriptRequests.push(request.url());
        });
        await page.emulateMedia({ reducedMotion });
        await page.setViewportSize(SHORT_VIEWPORT);
        await page.goto(`${e2eEnv.webUrl}/status`);
        await expect(quickLinksButton(page)).toBeVisible();
        await page.evaluate((top) => window.scrollTo(0, top), SCROLL_PAST_VIEWPORT_PX);
        await expect(backToTopButton(page)).toBeVisible();
        const beforePress = scriptRequests.length;

        await backToTopButton(page).click();
        await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
        await expect(page.locator(HOME_LINK)).toBeFocused();
        const afterPress = scriptRequests.slice(beforePress);
        if (expectChunk) {
          expect(afterPress).toHaveLength(1);
          expect(new URL(afterPress[0] ?? '').origin).toBe(new URL(e2eEnv.webUrl).origin);
        } else expect(afterPress).toHaveLength(0);
      });
    }

    test('on a CV page the footer and the stack are absent in print and the stack stays 44 px at the edge', async ({
      page,
    }) => {
      await page.setViewportSize(NARROW_VIEWPORT);
      await openWebAsOwner(page);
      await page.goto(`${e2eEnv.webUrl}/cv/b/${cvId}`);
      await expect(
        page.getByRole('heading', { level: 1, name: 'E2E Footer Profile' }),
      ).toBeVisible();
      await expect(footerOf(page)).toBeVisible();
      await expectNoHorizontalScroll(page);

      const trigger = await quickLinksButton(page).boundingBox();
      expect(trigger?.width).toBe(ROUND_BUTTON_PX);
      expect(trigger?.height).toBe(ROUND_BUTTON_PX);
      expect(NARROW_VIEWPORT.width - ((trigger?.x ?? 0) + (trigger?.width ?? 0))).toBeCloseTo(
        STACK_EDGE_PX,
        0,
      );

      await page.emulateMedia({ media: 'print' });
      await expect(footerOf(page)).toBeHidden();
      await expect(quickLinksButton(page)).toBeHidden();
    });

    test('print hides the footer and the stack on the public pages', async ({ page }) => {
      await page.setViewportSize(DESKTOP_VIEWPORT);
      await page.goto(e2eEnv.webUrl);
      await expect(footerOf(page)).toBeVisible();
      await page.emulateMedia({ media: 'print' });
      await expect(footerOf(page)).toBeHidden();
      await expect(quickLinksButton(page)).toBeHidden();
    });
  },
);

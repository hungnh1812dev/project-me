import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import { expectNoViolation, watchCsp } from '../src/CspWatch.fixture';
import { e2eEnv } from '../src/E2e.env';
import { publishSingleDocument, type RestoreDocument } from '../src/PublishedDocument.fixture';
import { ownerApiToken } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

/**
 * Formatted values saved through the API into the footer, page-not-found and consent single types
 * render as sanitized HTML on the web: no visible tags, no script, no CSP report (CTR-6, CTR-A-14).
 * The spec publishes its own newest document of each type and deletes it afterwards.
 */
const FOOTER_SLUG = 'footer';
const NOT_FOUND_SLUG = 'page-not-found';
const CONSENT_SLUG = 'module-consent';
const STATUS_SLUG = 'page-status';
const STATUS_TITLE = 'E2E status page title';
const STATUS_FIELDS = [
  'description',
  'cardTitle',
  'cardDescription',
  'endpointLabel',
  'lastCheckedLabel',
  'notCheckedYet',
  'stateChecking',
  'stateOk',
  'stateError',
  'errorHint',
  'checkAgain',
];
const MISSING_PATH = '/e2e-richtext-missing-path';
const BANNER_SELECTOR = '[data-consent-banner]';

const STRONG_TEXT = 'Bold formatted words';
const PLAIN_TEXT = 'surrounding plain text';
const FORMATTED =
  `<p>${PLAIN_TEXT} <strong>${STRONG_TEXT}</strong></p>` +
  '<script>window.e2ePwned=1</script><img src=x onerror="window.e2ePwned=1">';

const NEW_TAB_TEXT = 'New tab link';
const SAME_TAB_TEXT = 'Same tab link';
const FOREIGN_TARGET_TEXT = 'Foreign target link';
const NEW_TAB_PATH = '/status';
const NEW_TAB_ATTR = '_blank';
const NEW_TAB_REL = 'noopener noreferrer';
const LINKS = (base: string) =>
  `<p><a href="${base}${NEW_TAB_PATH}" target="_blank" rel="noopener noreferrer">${NEW_TAB_TEXT}</a> ` +
  `<a href="${base}${NEW_TAB_PATH}">${SAME_TAB_TEXT}</a> ` +
  `<a href="${base}${NEW_TAB_PATH}" target="_top">${FOREIGN_TARGET_TEXT}</a></p>`;

test.describe(
  'formatted values of footer, not-found and consent',
  { tag: ['@web', '@cms-api', '@public-site'] },
  () => {
    const restores: RestoreDocument[] = [];
    let token = '';

    const publishValues = async (
      request: APIRequestContext,
      slug: string,
      values: Record<string, unknown>,
    ): Promise<void> => {
      restores.push(await publishSingleDocument(request, token, slug, { values }));
    };

    const expectFormattedAndSafe = async (page: Page, scope: string): Promise<void> => {
      const region = page.locator(scope);
      await expect(region.getByText(STRONG_TEXT)).toBeVisible();
      await expect(region.locator('strong')).toHaveText(STRONG_TEXT);
      await expect(region).not.toContainText('<strong>');
      await expect(region).not.toContainText('<script');
      expect(await region.locator('script, img[onerror]').count()).toBe(0);
      expect(await page.evaluate(() => 'e2ePwned' in window)).toBe(false);
    };

    test.beforeAll(async ({ request }) => {
      token = await ownerApiToken(request);
      await publishValues(request, FOOTER_SLUG, {
        description: FORMATTED + LINKS(e2eEnv.webUrl),
        copyright: 'e2e copyright',
        linksTitle: 'e2e links',
      });
      await publishValues(request, NOT_FOUND_SLUG, {
        title: 'e2e not found',
        description: FORMATTED,
      });
      await publishValues(request, STATUS_SLUG, {
        title: STATUS_TITLE,
        ...Object.fromEntries(STATUS_FIELDS.map((name) => [name, `e2e ${name}`])),
      });
      await publishValues(request, CONSENT_SLUG, {
        message: FORMATTED,
        accept: 'Accept',
        reject: 'Reject',
        settings: 'Settings',
      });
    });

    test.afterAll(async ({ request }) => {
      for (const restore of restores.reverse()) await restore(request);
    });

    test('the footer description shows the formatted text without tags or script', async ({
      page,
    }) => {
      const readViolations = await watchCsp(page);
      await page.goto(e2eEnv.webUrl);
      await expectFormattedAndSafe(page, 'footer');
      await expectNoViolation(readViolations, 'the footer');
    });

    test('a new-tab link renders with target _blank and noopener, opens a new page; other links stay in the tab', async ({
      page,
    }) => {
      await page.goto(e2eEnv.webUrl);
      const footer = page.locator('footer');
      const newTab = footer.getByRole('link', { name: NEW_TAB_TEXT });
      await expect(newTab).toHaveAttribute('target', NEW_TAB_ATTR);
      await expect(newTab).toHaveAttribute('rel', NEW_TAB_REL);
      for (const text of [SAME_TAB_TEXT, FOREIGN_TARGET_TEXT]) {
        const stayLink = footer.getByRole('link', { name: text });
        await expect(stayLink).not.toHaveAttribute('target', /.+/);
        await expect(stayLink).not.toHaveAttribute('rel', /.+/);
      }
      const [opened] = await Promise.all([page.context().waitForEvent('page'), newTab.click()]);
      await opened.waitForLoadState();
      expect(new URL(opened.url()).pathname).toBe(NEW_TAB_PATH);
      expect(new URL(page.url()).pathname).toBe('/');
      await opened.close();
    });

    test('the not-found description shows the formatted text without tags or script', async ({
      page,
    }) => {
      const readViolations = await watchCsp(page);
      await page.goto(`${e2eEnv.webUrl}${MISSING_PATH}`);
      await expectFormattedAndSafe(page, 'main');
      await expectNoViolation(readViolations, 'the not-found page');
    });

    test('the consent message shows the formatted text and the banner keeps its label', async ({
      page,
    }) => {
      const readViolations = await watchCsp(page);
      await page.goto(e2eEnv.webUrl);
      const csp =
        (await page.request.get(e2eEnv.webUrl)).headers()['content-security-policy'] ?? '';
      test.skip(
        !csp.includes('googletagmanager'),
        'the stack has no WEB_GTM_ID, so the web shows no consent banner',
      );
      const banner = page.locator(BANNER_SELECTOR);
      await expectFormattedAndSafe(page, BANNER_SELECTOR);
      const labelledBy = await banner.getAttribute('aria-labelledby');
      expect(labelledBy).not.toBeNull();
      await expect(page.locator(`#${labelledBy}`)).toContainText(STRONG_TEXT);
      await expectNoViolation(readViolations, 'the consent banner');
    });

    test('the status page reads its text from the page-status type', async ({ page }) => {
      await page.goto(`${e2eEnv.webUrl}/status`);
      await expect(page.getByRole('heading', { level: 1, name: STATUS_TITLE })).toBeVisible();
      await expect(page.getByRole('heading', { level: 2, name: 'e2e cardTitle' })).toBeVisible();
    });
  },
);

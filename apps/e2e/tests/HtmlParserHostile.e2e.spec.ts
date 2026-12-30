import { expect, test } from '@playwright/test';

import { e2eEnv } from '../src/E2e.env';
import { publishSingleDocument, type RestoreDocument } from '../src/PublishedDocument.fixture';
import { ownerApiToken } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

/**
 * Hostile markup stored in the footer description never reaches the server HTML or the browser
 * DOM: no `javascript:` link, no event handler, no script and no image off the allowed origins
 * (WEB-15, D13). The spec publishes its own footer document and deletes it afterwards.
 */
const FOOTER_SLUG = 'footer';
const SAFE_TEXT = 'html parser hostile safe words';
// A plain `http:` image: an absolute `https:` image is kept by the external image rule (RT-4).
const FOREIGN_IMAGE = 'http://hostile-origin.example/pixel.png';
const HOSTILE_VALUE =
  `<p>${SAFE_TEXT}</p>` +
  '<a href="javascript:window.e2ePwned=1">bad link</a>' +
  '<img src=x onerror="window.e2ePwned=1">' +
  `<img src="${FOREIGN_IMAGE}">` +
  '<script>window.e2ePwned=1</script>';
const FORBIDDEN_IN_MARKUP = ['javascript:', 'onerror', 'hostile-origin.example', '<script>window'];

test.describe('hostile footer description', { tag: ['@web', '@cms-api', '@public-site'] }, () => {
  let restoreFooter: RestoreDocument | undefined;

  test.beforeAll(async ({ request }) => {
    restoreFooter = await publishSingleDocument(
      request,
      await ownerApiToken(request),
      FOOTER_SLUG,
      {
        values: { description: HOSTILE_VALUE, copyright: 'e2e copyright', linksTitle: 'links' },
      },
    );
  });

  test.afterAll(async ({ request }) => {
    if (process.env.E2E_KEEP_HOSTILE_FOOTER !== '1') await restoreFooter?.(request);
  });

  test('the served HTML and the DOM hold none of the hostile markup', async ({ page }) => {
    const served = await (await page.request.get(e2eEnv.webUrl)).text();
    expect(served).toContain(SAFE_TEXT);
    for (const forbidden of FORBIDDEN_IN_MARKUP) {
      expect(served, `served HTML has ${forbidden}`).not.toContain(forbidden);
    }
    await page.goto(e2eEnv.webUrl);
    await expect(page.locator('footer').getByText(SAFE_TEXT)).toBeVisible();
    const dom = await page.content();
    for (const forbidden of FORBIDDEN_IN_MARKUP) {
      expect(dom, `DOM has ${forbidden}`).not.toContain(forbidden);
    }
    expect(await page.locator('footer a[href^="javascript"]').count()).toBe(0);
    expect(await page.evaluate(() => 'e2ePwned' in window)).toBe(false);
  });
});

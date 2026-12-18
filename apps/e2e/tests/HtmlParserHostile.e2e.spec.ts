import { expect, test, type APIRequestContext } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { HTTP } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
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
const FOREIGN_IMAGE = 'https://hostile-origin.example/pixel.png';
const HOSTILE_VALUE =
  `<p>${SAFE_TEXT}</p>` +
  '<a href="javascript:window.e2ePwned=1">bad link</a>' +
  '<img src=x onerror="window.e2ePwned=1">' +
  `<img src="${FOREIGN_IMAGE}">` +
  '<script>window.e2ePwned=1</script>';
const FORBIDDEN_IN_MARKUP = ['javascript:', 'onerror', 'hostile-origin.example', '<script>window'];

test.describe('hostile footer description', { tag: ['@web', '@cms-api', '@public-site'] }, () => {
  let documentId = '';
  let headers: { authorization: string };

  const deleteFooter = async (request: APIRequestContext): Promise<void> => {
    if (documentId !== '') {
      await request.delete(apiUrl(API_PATHS.document(FOOTER_SLUG, documentId)), { headers });
    }
  };

  test.beforeAll(async ({ request }) => {
    headers = { authorization: `Bearer ${await ownerApiToken(request)}` };
    const draft = await request.post(apiUrl(API_PATHS.documents(FOOTER_SLUG)), {
      headers,
      data: {
        values: { description: HOSTILE_VALUE, copyright: 'e2e copyright', linksTitle: 'links' },
      },
    });
    expect(draft.status()).toBe(HTTP.CREATED);
    const body = (await draft.json()) as { documentId: string; version: number };
    documentId = body.documentId;
    const published = await request.post(
      apiUrl(API_PATHS.documentPublish(FOOTER_SLUG, documentId)),
      { headers, data: { expectedVersion: body.version } },
    );
    expect(published.ok()).toBe(true);
  });

  test.afterAll(async ({ request }) => {
    if (process.env.E2E_KEEP_HOSTILE_FOOTER !== '1') await deleteFooter(request);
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

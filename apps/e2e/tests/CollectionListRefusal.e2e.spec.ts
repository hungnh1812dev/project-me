import { expect, test } from '@playwright/test';

import { contentListPath } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { HTTP, PAGE_CV_B_SLUG } from '../src/E2e.constants';
import { signInAsOwner } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PAGE_CV_B_SLUG);

/** FX15: a list request refused with 400 whose body has no string `message` must not leave a blank alert or a bare empty table. */

const LIST_ROUTE = `**/documents/collection/${PAGE_CV_B_SLUG}?*`;

const REFUSALS: [string, string, string][] = [
  ['an array message', 'application/json', JSON.stringify({ message: ['page must be a number'] })],
  ['an object message', 'application/json', JSON.stringify({ message: { reason: 'bad' } })],
  ['an html body', 'text/html', '<html><body>400 Bad Request</body></html>'],
];

test.describe('collection list refusal', { tag: ['@cms-admin', '@content-editing'] }, () => {
  for (const [name, contentType, body] of REFUSALS) {
    test(`FX15 a 400 with ${name} on the first load shows a visible error`, async ({ page }) => {
      await signInAsOwner(page);
      await page.route(LIST_ROUTE, (route) =>
        route.fulfill({ status: HTTP.BAD_REQUEST, contentType, body }),
      );
      await page.goto(contentListPath(PAGE_CV_B_SLUG));
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForTimeout(1500);
      const alerts = await main.getByRole('alert').allTextContents();
      const visibleError = alerts.some((text) => text.trim() !== '');
      const retry = await main.getByRole('button', { name: /try again|retry/i }).count();
      expect(visibleError || retry > 0, `alerts: ${JSON.stringify(alerts)}`).toBe(true);
    });
  }
});

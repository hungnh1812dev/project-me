import { expect, test } from '@playwright/test';

import { REMOVED_BFF_PATHS } from '../src/Api.endpoints';
import { WEB_COPY } from '../src/Apps.contract';
import { CV_PRINT_LABEL } from '../src/CvPrint.fixture';
import { HTTP, SLOW_STATE_TIMEOUT_MS } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

/**
 * apps/web home page: it renders the module status card, a title and a description from the status text,
 * with the card named by its title (`#api-status-title`). The card's live state is covered by the admin
 * status spec (AdminHomeStatus); this spec checks the public home renders, `/` and `/status` show the
 * web status card with no CV print button, and the removed `/bff/v1` paths answer 404.
 */
test.describe('web home', { tag: ['@web', '@public-site'] }, () => {
  test('home renders the module status title and card', async ({ page }) => {
    const response = await page.goto(e2eEnv.webUrl);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('#api-status-title')).toBeVisible();
  });

  test(
    'the home page and /status show the status card',
    { tag: '@smoke' },
    async ({ page, request }) => {
      await page.goto(e2eEnv.webUrl);
      await expect(page.getByText(WEB_COPY.status.state.ok)).toBeVisible({
        timeout: SLOW_STATE_TIMEOUT_MS,
      });
      await page.getByRole('button', { name: WEB_COPY.status.checkAgain }).click();
      await expect(page.getByText(WEB_COPY.status.state.ok)).toBeVisible({
        timeout: SLOW_STATE_TIMEOUT_MS,
      });

      expect((await request.get(`${e2eEnv.webUrl}/status`)).status()).toBe(HTTP.OK);
      await page.goto(`${e2eEnv.webUrl}/status`);
      await expect(page.getByText(WEB_COPY.status.state.ok)).toBeVisible({
        timeout: SLOW_STATE_TIMEOUT_MS,
      });
    },
  );

  test('no print button on / and /status', async ({ page }) => {
    for (const path of ['/', '/status']) {
      await page.goto(`${e2eEnv.webUrl}${path}`);
      await expect(page.getByRole('banner')).toBeVisible();
      await expect(page.getByRole('button', { name: CV_PRINT_LABEL, exact: true })).toHaveCount(0);
    }
  });

  test('the removed /bff/v1 path answers 404 on the web origin', async ({ request }) => {
    for (const path of [
      REMOVED_BFF_PATHS.HEALTH,
      REMOVED_BFF_PATHS.SESSION,
      REMOVED_BFF_PATHS.CV,
    ]) {
      expect((await request.get(`${e2eEnv.webUrl}${path}`)).status(), path).toBe(HTTP.NOT_FOUND);
    }
    const login = await request.post(`${e2eEnv.webUrl}${REMOVED_BFF_PATHS.LOGIN}`, { data: {} });
    expect(login.status(), REMOVED_BFF_PATHS.LOGIN).toBe(HTTP.NOT_FOUND);
  });
});

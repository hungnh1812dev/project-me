import { expect, test } from '@playwright/test';

import { e2eEnv } from '../src/E2e.env';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

/**
 * apps/web home page: it renders the module status card, a title and a description from the status text,
 * with the card named by its title (`#api-status-title`). The card's live state is covered by the admin
 * status spec (AdminHomeStatus); this spec only checks the public home renders.
 */
test.describe('web home', { tag: ['@web', '@public-site'] }, () => {
  test('home renders the module status title and card', async ({ page }) => {
    const response = await page.goto(e2eEnv.webUrl);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('#api-status-title')).toBeVisible();
  });
});

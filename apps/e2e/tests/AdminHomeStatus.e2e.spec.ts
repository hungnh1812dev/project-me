import { expect, test } from '@playwright/test';

import { ADMIN_COPY } from '../src/Apps.contract';
import { signInAsOwner } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const status = ADMIN_COPY.status;

test.describe('admin home status card', { tag: ['@cms-admin', '@cms-api'] }, () => {
  test.beforeEach(async ({ page }) => {
    await signInAsOwner(page);
  });

  test('the home page reports the content API as operational', async ({ page }) => {
    await expect(page.locator('#api-status-title')).toBeVisible();
    await expect(page.getByText(status.state.ok, { exact: true })).toBeVisible();
  });

  test('check again re-reads the API and it stays operational', async ({ page }) => {
    await expect(page.getByText(status.state.ok, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: status.checkAgain }).click();
    await expect(page.getByText(status.state.ok, { exact: true })).toBeVisible();
  });
});

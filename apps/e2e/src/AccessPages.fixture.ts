import { expect, type Locator, type Page } from '@playwright/test';

import { ADMIN_COPY } from './Apps.contract';
import { PAGE_CV_A_SLUG } from './E2e.constants';

const access = ADMIN_COPY.access;

export const accountRow = (page: Page, email: string): Locator =>
  page.getByRole('row').filter({ hasText: email });

/**
 * The accounts list is paginated and a kept stack keeps every account earlier
 * runs invited, so a new row can sit on a later page: walks Next until it shows.
 */
export async function revealAccountRow(page: Page, email: string): Promise<Locator> {
  const row = accountRow(page, email);
  const pagination = page.getByRole('navigation', { name: access.accounts.pagination.label });
  const next = pagination.getByRole('button', { name: access.accounts.pagination.next });
  while ((await row.count()) === 0 && (await next.isEnabled())) {
    const before = await pagination.textContent();
    await next.click();
    // The next page loads asynchronously: wait for the range to change before looking again.
    await expect.poll(() => pagination.textContent()).not.toBe(before);
  }
  return row;
}

export async function openRole(page: Page, name: string): Promise<void> {
  await page.goto('/roles');
  await page.getByRole('link', { name: access.roles.open(name) }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

export const permissionCell = (page: Page, action: string, subject: string): Locator =>
  page.getByRole('checkbox', {
    name: access.matrix.cellLabel(action, subject),
    exact: true,
  });

export const roleSaveButton = (page: Page): Locator =>
  page.getByRole('button', { name: access.role.save });

export const roleDiscardButton = (page: Page): Locator =>
  page.getByRole('button', { name: access.role.discard });

const readCvPageCell = (page: Page): Locator =>
  permissionCell(page, access.matrix.actions.read, PAGE_CV_A_SLUG);

/** Lets the Editor role read only the `position` field of page-cv-a. */
export async function limitEditorToPositionField(page: Page): Promise<void> {
  await openRole(page, 'Editor');
  await readCvPageCell(page).check();
  await page
    .getByRole('button', { name: access.matrix.detailsLabel(PAGE_CV_A_SLUG), exact: true })
    .click();
  await page.getByRole('radio', { name: access.fields.some }).check();
  await page
    .getByRole('group', { name: access.fields.readable })
    .getByRole('checkbox', { name: 'position', exact: true })
    .check();
  await roleSaveButton(page).click();
  await expect(page.getByRole('status')).toContainText('Permissions saved');
}

/** Puts the shared Editor role back to reading no page-cv-a. */
export async function restoreEditorRole(page: Page): Promise<void> {
  await openRole(page, 'Editor');
  await readCvPageCell(page).uncheck();
  await roleSaveButton(page).click();
  await expect(page.getByRole('status')).toBeVisible();
}

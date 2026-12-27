import { expect, test, type Page } from '@playwright/test';

import { openRole, permissionCell, roleSaveButton } from '../src/AccessPages.fixture';
import { ADMIN_COPY } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { PROFILE_SLUG } from '../src/E2e.constants';
import { toast } from '../src/Locators.fixture';
import { setReviewerRoleRows, signInAsOwner } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PROFILE_SLUG);

const access = ADMIN_COPY.access;
const READER_ROLE_NAME = 'Reviewer';
const EDITOR_ROLE_NAME = 'Editor';
const SENSITIVE_FIELDS = ['address', 'phone', 'email', 'github'];
const PLAIN_FIELDS = ['name', 'linkedin', 'avatar'];

interface SavedRow {
  readonly subject: string;
  readonly action: string;
  readonly readableFields: string[] | null;
}

const readCell = (page: Page) => permissionCell(page, access.matrix.actions.read, PROFILE_SLUG);
const readableGroup = (page: Page) => page.getByRole('group', { name: access.fields.readable });

async function openDetails(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: access.matrix.detailsLabel(PROFILE_SLUG), exact: true })
    .click();
}

/** The `PUT /roles/:id/permissions` request the next Save sends. */
async function saveAndCapture(page: Page): Promise<SavedRow[]> {
  const sent = page.waitForRequest(
    (request) => request.method() === 'PUT' && request.url().includes('/permissions'),
  );
  await roleSaveButton(page).click();
  const body = (await sent).postDataJSON() as { permissions: SavedRow[] };
  await expect(toast(page, access.role.saved.slice(0, 'Permissions saved'.length))).toBeVisible();
  return body.permissions;
}

test.describe.serial(
  'permission editor shows the sensitive default of a masked role',
  { tag: ['@cms-admin', '@access-admin'] },
  () => {
    let page: Page;

    test.beforeAll(async ({ browser }) => {
      page = await (await browser.newContext()).newPage();
      await signInAsOwner(page);
    });

    test.afterAll(async ({ playwright }) => {
      const api = await playwright.request.newContext();
      await setReviewerRoleRows(api, []);
      await api.dispose();
      await page.context().close();
    });

    test('the reviewer read cell offers "All fields except sensitive" and starts the selection without the sensitive fields', async () => {
      await openRole(page, READER_ROLE_NAME);
      await readCell(page).check();
      await openDetails(page);
      await expect(
        page.getByRole('radio', { name: access.fields.allExceptSensitive }),
      ).toBeChecked();
      await expect(page.getByRole('radio', { name: access.fields.all, exact: true })).toHaveCount(
        0,
      );

      await page.getByRole('radio', { name: access.fields.some }).check();
      for (const field of PLAIN_FIELDS) {
        await expect(
          readableGroup(page).getByRole('checkbox', { name: field, exact: true }),
        ).toBeChecked();
      }
      for (const field of SENSITIVE_FIELDS) {
        await expect(
          readableGroup(page).getByRole('checkbox', { name: field, exact: true }),
        ).not.toBeChecked();
      }
      await expect(page.getByText(access.fields.sensitive, { exact: true })).toHaveCount(
        SENSITIVE_FIELDS.length,
      );
    });

    test('ticking phone and saving sends and stores readableFields with phone', async () => {
      await readableGroup(page).getByRole('checkbox', { name: 'phone', exact: true }).check();
      const rows = await saveAndCapture(page);
      const row = rows.find((candidate) => candidate.subject === PROFILE_SLUG);
      expect(row?.readableFields).toContain('phone');
      expect(row?.readableFields).not.toContain('address');

      await page.reload();
      await openDetails(page);
      await expect(
        readableGroup(page).getByRole('checkbox', { name: 'phone', exact: true }),
      ).toBeChecked();
      await expect(
        readableGroup(page).getByRole('checkbox', { name: 'email', exact: true }),
      ).not.toBeChecked();
    });

    test('going back to the all choice saves a null list, not the prefilled one', async () => {
      await page.getByRole('radio', { name: access.fields.allExceptSensitive }).check();
      const rows = await saveAndCapture(page);
      expect(
        rows.find((candidate) => candidate.subject === PROFILE_SLUG)?.readableFields,
      ).toBeNull();
    });

    test('an editor read cell still reads "All fields", and a new read cell starts as null', async () => {
      await openRole(page, EDITOR_ROLE_NAME);
      const cell = readCell(page);
      if (!(await cell.isChecked())) await cell.check();
      await openDetails(page);
      await expect(page.getByRole('radio', { name: access.fields.all, exact: true })).toBeChecked();
      await expect(page.getByRole('radio', { name: access.fields.allExceptSensitive })).toHaveCount(
        0,
      );
    });
  },
);

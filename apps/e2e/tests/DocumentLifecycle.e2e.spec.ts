import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import {
  ADMIN_COPY,
  API_ERROR_CODES,
  contentEditPath,
  contentListPath,
  contentNewPath,
} from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { HTTP, PAGE_CV_A_SLUG, RUN_ID } from '../src/E2e.constants';
import { toast } from '../src/Locators.fixture';
import {
  bearer,
  ownerApiToken,
  signInAsOwner,
  signInAsOwnerWithRole,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PAGE_CV_A_SLUG);

const copy = ADMIN_COPY.content;
const actions = copy.actions;
const states = copy.publishState;
const bulk = copy.bulk;

const NAME_FIELD = 'name';
const NAME_LABEL = /^Name/;
const FIRST = `Lifecycle ${RUN_ID}`;
const EDITED = `${FIRST} edited`;
const SECOND = `Lifecycle second ${RUN_ID}`;
const BULK_NAME = `Lifecycle bulk ${RUN_ID}`;
const MOBILE_WIDTH = 375;
const MOBILE_HEIGHT = 800;
const SCROLL_TOLERANCE_PX = 1;

const NO_PUBLISH_ROLE = { slug: `qc-nopub-${RUN_ID}`, name: `QC no publish ${RUN_ID}`, rank: 20 };
const FIELD_LIMITED_ROLE = {
  slug: `qc-fieldlim-${RUN_ID}`,
  name: `QC field limited ${RUN_ID}`,
  rank: 21,
};
const READ_ROW = { subject: PAGE_CV_A_SLUG, action: 'read' };
const UPDATE_ROW = { subject: PAGE_CV_A_SLUG, action: 'update' };
const LIMITED_UPDATE_ROW = { ...UPDATE_ROW, writableFields: [NAME_FIELD] };

const ROLE_ROWS = {
  [NO_PUBLISH_ROLE.slug]: [READ_ROW, UPDATE_ROW],
  [FIELD_LIMITED_ROLE.slug]: [
    READ_ROW,
    LIMITED_UPDATE_ROW,
    { subject: PAGE_CV_A_SLUG, action: 'publish' },
    { subject: PAGE_CV_A_SLUG, action: 'unpublish' },
  ],
};

const button = (page: Page, name: string): Locator =>
  page.getByRole('button', { name, exact: true });
const moreActions = (page: Page): Locator => button(page, actions.moreActions);
const menuItem = (page: Page, name: string): Locator =>
  page.getByRole('menuitem', { name, exact: true });

type MenuItemState = 'enabled' | 'disabled' | 'absent';

/** Opens the "More actions" menu when it is closed; false when the page has no menu (it has no item). */
async function openMoreActions(page: Page): Promise<boolean> {
  if ((await moreActions(page).count()) === 0) return false;
  const menu = page.getByRole('menu', { name: actions.moreActions });
  if (!(await menu.isVisible())) await moreActions(page).click();
  await expect(menu).toBeVisible();
  return true;
}

async function expectMenuItem(page: Page, name: string, state: MenuItemState): Promise<void> {
  const hasMenu = await openMoreActions(page);
  const item = menuItem(page, name);
  if (state === 'absent') await expect(item).toHaveCount(0);
  else if (state === 'enabled') await expect(item).toBeEnabled();
  else await expect(item).toBeDisabled();
  if (!hasMenu) return;
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu', { name: actions.moreActions })).toBeHidden();
}

async function clickMenuItem(page: Page, name: string): Promise<void> {
  await openMoreActions(page);
  await menuItem(page, name).click();
}

const badge = (page: Page, text: string): Locator =>
  page.getByRole('main').getByText(text, { exact: true }).first();
const listRow = (page: Page, name: string): Locator =>
  page.getByRole('row').filter({ has: page.getByRole('link', { name, exact: true }) });

async function writeApi(
  request: APIRequestContext,
  token: string,
  path: string,
  data: unknown,
  method: 'post' | 'put' = 'post',
) {
  return request[method](apiUrl(path), { headers: bearer(token), data });
}

async function createDraft(request: APIRequestContext, token: string, position: string) {
  const response = await writeApi(request, token, API_PATHS.collectionDocuments(PAGE_CV_A_SLUG), {
    values: { [NAME_FIELD]: position },
  });
  expect(response.status()).toBe(HTTP.CREATED);
  return (await response.json()) as { documentId: string; version: number };
}

async function openEdit(page: Page, documentId: string) {
  await page.goto(contentEditPath(PAGE_CV_A_SLUG, documentId));
  await expect(page.getByLabel(NAME_LABEL)).toBeVisible();
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(SCROLL_TOLERANCE_PX);
}

test.describe.serial(
  'document lifecycle: badge, actions and Status column',
  { tag: ['@cms-admin', '@cms-api', '@content-editing', '@smoke'] },
  () => {
    let page: Page;
    let token: string;
    let documentId: string;
    const consoleProblems: string[] = [];
    const roleIds: string[] = [];

    test.beforeAll(async ({ browser, request }) => {
      token = await ownerApiToken(request);
      for (const role of [NO_PUBLISH_ROLE, FIELD_LIMITED_ROLE]) {
        const created = await writeApi(request, token, API_PATHS.ROLES, role);
        expect(created.status()).toBe(HTTP.CREATED);
        const { id } = (await created.json()) as { id: string };
        roleIds.push(id);
        const rows = await writeApi(
          request,
          token,
          `${API_PATHS.ROLES}/${id}/permissions`,
          { permissions: ROLE_ROWS[role.slug] },
          'put',
        );
        expect(rows.status()).toBe(HTTP.OK);
      }
      page = await (await browser.newContext()).newPage();
      page.on('console', (message) => {
        if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
          consoleProblems.push(message.text());
        }
      });
      page.on('pageerror', (error) => consoleProblems.push(error.message));
      await signInAsOwner(page);
    });

    test.afterAll(async ({ request }) => {
      await page.context().close();
      for (const id of roleIds) {
        await request.delete(apiUrl(`${API_PATHS.ROLES}/${id}`), { headers: bearer(token) });
      }
    });

    test('a new unsaved document shows Save only and no badge; saving gives Draft', async () => {
      await page.goto(contentNewPath(PAGE_CV_A_SLUG));
      await expect(page.getByLabel(NAME_LABEL)).toBeVisible();
      await expect(button(page, actions.publish)).toHaveCount(0);
      await expectMenuItem(page, actions.unpublish, 'absent');
      await expectMenuItem(page, actions.discard, 'absent');
      for (const text of Object.values(states)) await expect(badge(page, text)).toHaveCount(0);

      await page.getByLabel(NAME_LABEL).fill(FIRST);
      await button(page, copy.save).click();
      await expect(page).toHaveURL(/\/page-cv-a\/(?!new$)[^/]+$/);
      documentId = page.url().split('/').pop() as string;
      await expect(badge(page, states.draft)).toBeVisible();
    });

    test('Draft: Publish needs a clean form; Unpublish and Discard are disabled', async () => {
      await expect(button(page, copy.save)).toBeDisabled();
      await expect(button(page, actions.publish)).toBeEnabled();
      await expectMenuItem(page, actions.unpublish, 'disabled');
      await expectMenuItem(page, actions.discard, 'disabled');

      await page.getByLabel(NAME_LABEL).fill(`${FIRST} typing`);
      await expect(button(page, copy.save)).toBeEnabled();
      await expect(button(page, actions.publish)).toBeDisabled();
      await page.getByLabel(NAME_LABEL).fill(FIRST);
      await expect(button(page, actions.publish)).toBeEnabled();
    });

    test('Status column shows Draft and has a sort control (CLT-12)', async () => {
      await page.goto(contentListPath(PAGE_CV_A_SLUG));
      const header = page.getByRole('columnheader', { name: copy.collection.columns.status });
      await expect(header).toBeVisible();
      await expect(header.getByRole('button')).toHaveCount(1);
      await expect(listRow(page, FIRST)).toContainText(states.draft);
    });

    test('Publish: Published badge, notice, published read has the values', async ({ request }) => {
      await openEdit(page, documentId);
      await button(page, actions.publish).click();
      await expect(toast(page, actions.published)).toBeVisible();
      await expect(badge(page, states.published)).toBeVisible();
      await expect(button(page, actions.publish)).toBeDisabled();
      await expectMenuItem(page, actions.unpublish, 'enabled');
      await expectMenuItem(page, actions.discard, 'disabled');

      const publishedRead = await request.get(
        apiUrl(API_PATHS.collectionDocument(PAGE_CV_A_SLUG, documentId)),
        {
          headers: bearer(token),
        },
      );
      expect(publishedRead.status()).toBe(HTTP.OK);
      const body = (await publishedRead.json()) as {
        values: Record<string, string>;
        publishState?: string;
      };
      expect(body.values[NAME_FIELD]).toBe(FIRST);
      expect(body.publishState).toBe('published');
    });

    test('Save an edit: Modified badge, Discard and Publish enabled, published read unchanged', async ({
      request,
    }) => {
      await page.getByLabel(NAME_LABEL).fill(EDITED);
      await button(page, copy.save).click();
      await expect(toast(page, copy.saved)).toBeVisible();
      await expect(badge(page, states.modified)).toBeVisible();
      await expectMenuItem(page, actions.discard, 'enabled');
      await expect(button(page, actions.publish)).toBeEnabled();

      const publishedRead = await request.get(
        apiUrl(API_PATHS.collectionDocument(PAGE_CV_A_SLUG, documentId)),
        {
          headers: bearer(token),
        },
      );
      const body = (await publishedRead.json()) as { values: Record<string, string> };
      expect(body.values[NAME_FIELD]).toBe(FIRST);

      await page.goto(contentListPath(PAGE_CV_A_SLUG));
      await expect(listRow(page, EDITED)).toContainText(states.modified);
    });

    test('Discard dialog: Cancel is focused first, names the lost changes and returns focus', async () => {
      await openEdit(page, documentId);
      const trigger = moreActions(page);
      await clickMenuItem(page, actions.discard);
      const dialog = page.getByRole('dialog', { name: actions.discardDialog.title });
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(actions.discardDialog.description);
      await expect(
        dialog.getByRole('button', { name: actions.discardDialog.cancel }),
      ).toBeFocused();
      await expect(dialog).not.toContainText(actions.discardDialog.unsavedEdits);
      await dialog.getByRole('button', { name: actions.discardDialog.cancel }).click();
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
      await expect(badge(page, states.modified)).toBeVisible();
      await expect(page.getByLabel(NAME_LABEL)).toHaveValue(EDITED);

      // With a dirty form the dialog also names the unsaved edits.
      await page.getByLabel(NAME_LABEL).fill(`${EDITED} unsaved`);
      await clickMenuItem(page, actions.discard);
      await expect(dialog).toContainText(actions.discardDialog.unsavedEdits);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await page.getByLabel(NAME_LABEL).fill(EDITED);
    });

    test('Discard: draft goes back to the published values, badge Published', async () => {
      await openEdit(page, documentId);
      await clickMenuItem(page, actions.discard);
      const dialog = page.getByRole('dialog', { name: actions.discardDialog.title });
      await dialog.getByRole('button', { name: actions.discardDialog.confirm }).click();
      await expect(toast(page, actions.discarded)).toBeVisible();
      await expect(badge(page, states.published)).toBeVisible();
      await expect(page.getByLabel(NAME_LABEL)).toHaveValue(FIRST);
      await expectMenuItem(page, actions.discard, 'disabled');

      await page.goto(contentListPath(PAGE_CV_A_SLUG));
      await expect(listRow(page, FIRST)).toContainText(states.published);
    });

    test('Discard on a document that is not modified answers 409 DOCUMENT_NOT_MODIFIED', async ({
      request,
    }) => {
      const current = await request.get(
        `${apiUrl(API_PATHS.collectionDocument(PAGE_CV_A_SLUG, documentId))}?status=draft`,
        { headers: bearer(token) },
      );
      const { version, publishState } = (await current.json()) as {
        version: number;
        publishState: string;
      };
      expect(publishState).toBe('published');
      const discard = await writeApi(
        request,
        token,
        API_PATHS.collectionDocumentDiscard(PAGE_CV_A_SLUG, documentId),
        { expectedVersion: version },
      );
      expect(discard.status()).toBe(HTTP.CONFLICT);
      expect(((await discard.json()) as { errorCode: string }).errorCode).toBe(
        API_ERROR_CODES.DOCUMENT_NOT_MODIFIED,
      );
    });

    test('Unpublish: Cancel keeps it published; confirm gives Draft and removes the published read', async ({
      request,
    }) => {
      await openEdit(page, documentId);
      await clickMenuItem(page, actions.unpublish);
      const dialog = page.getByRole('dialog', { name: actions.unpublishDialog.title });
      await expect(
        dialog.getByRole('button', { name: actions.unpublishDialog.cancel }),
      ).toBeFocused();
      await dialog.getByRole('button', { name: actions.unpublishDialog.cancel }).click();
      await expect(dialog).toBeHidden();
      await expect(badge(page, states.published)).toBeVisible();

      await clickMenuItem(page, actions.unpublish);
      await dialog.getByRole('button', { name: actions.unpublishDialog.confirm }).click();
      await expect(toast(page, actions.unpublished)).toBeVisible();
      await expect(badge(page, states.draft)).toBeVisible();
      await expect(button(page, actions.publish)).toBeEnabled();

      const publishedRead = await request.get(
        apiUrl(API_PATHS.collectionDocument(PAGE_CV_A_SLUG, documentId)),
        {
          headers: bearer(token),
        },
      );
      expect(publishedRead.status()).toBe(HTTP.NOT_FOUND);

      await page.goto(contentListPath(PAGE_CV_A_SLUG));
      await expect(listRow(page, FIRST)).toContainText(states.draft);
    });

    test('a stale tab shows the conflict notice with Reload', async ({ request }) => {
      const draft = await createDraft(request, token, SECOND);
      await openEdit(page, draft.documentId);
      const other = await page.context().newPage();
      await openEdit(other, draft.documentId);
      await other.getByLabel(NAME_LABEL).fill(`${SECOND} saved elsewhere`);
      await button(other, copy.save).click();
      await expect(toast(other, copy.saved)).toBeVisible();
      await other.close();

      await button(page, actions.publish).click();
      await expect(page.getByText(copy.errors.conflict)).toBeVisible();
      await expect(page.getByRole('button', { name: copy.errors.reload })).toBeVisible();
      await page.getByRole('button', { name: copy.errors.reload }).click();
      await expect(page.getByLabel(NAME_LABEL)).toHaveValue(`${SECOND} saved elsewhere`);
    });

    test('bulk publish and unpublish update the Status column', async ({ request }) => {
      await createDraft(request, token, BULK_NAME);
      await page.goto(contentListPath(PAGE_CV_A_SLUG));
      await expect(listRow(page, BULK_NAME)).toContainText(states.draft);

      await page.getByRole('checkbox', { name: copy.collection.selectRow(BULK_NAME) }).check();
      await page.getByRole('button', { name: bulk.publish(1), exact: true }).click();
      await expect(listRow(page, BULK_NAME)).toContainText(states.published);

      await page.getByRole('checkbox', { name: copy.collection.selectRow(BULK_NAME) }).check();
      await page.getByRole('button', { name: bulk.unpublish(1), exact: true }).click();
      await expect(listRow(page, BULK_NAME)).toContainText(states.draft);
    });

    test('at 375 px the edit page and the list have no new horizontal overflow', async () => {
      await page.setViewportSize({ width: MOBILE_WIDTH, height: MOBILE_HEIGHT });
      await openEdit(page, documentId);
      await expectNoHorizontalOverflow(page);
      await expect(button(page, actions.publish)).toBeVisible();
      await page.goto(contentListPath(PAGE_CV_A_SLUG));
      await expect(
        page.getByRole('columnheader', { name: copy.collection.columns.status }),
      ).toBeAttached();
      await expectNoHorizontalOverflow(page);
      await page.setViewportSize({ width: 1280, height: 720 });
    });

    test('the whole walk logged no console error', () => {
      expect(consoleProblems).toEqual([]);
    });

    test('a role with update but no publish sees no Publish or Unpublish', async ({
      browser,
      request,
    }) => {
      const draft = await createDraft(request, token, `${FIRST} nopub`);
      await writeApi(
        request,
        token,
        API_PATHS.collectionDocumentPublish(PAGE_CV_A_SLUG, draft.documentId),
        {
          expectedVersion: draft.version,
        },
      );
      const roleContext = await browser.newContext();
      const rolePage = await roleContext.newPage();
      await signInAsOwnerWithRole(rolePage, NO_PUBLISH_ROLE.slug);
      await openEdit(rolePage, draft.documentId);
      await expect(badge(rolePage, states.published)).toBeVisible();
      await expect(button(rolePage, actions.publish)).toHaveCount(0);
      await expectMenuItem(rolePage, actions.unpublish, 'absent');
      await expect(button(rolePage, copy.save)).toBeVisible();
      await roleContext.close();
    });

    test('a field-limited update role sees no Discard, and the API refuses its discard', async ({
      browser,
      request,
    }) => {
      const draft = await createDraft(request, token, `${FIRST} limited`);
      const publish = await writeApi(
        request,
        token,
        API_PATHS.collectionDocumentPublish(PAGE_CV_A_SLUG, draft.documentId),
        { expectedVersion: draft.version },
      );
      expect(publish.status()).toBe(HTTP.OK);
      const roleContext = await browser.newContext();
      const rolePage = await roleContext.newPage();
      await signInAsOwnerWithRole(rolePage, FIELD_LIMITED_ROLE.slug);
      await openEdit(rolePage, draft.documentId);
      await expectMenuItem(rolePage, actions.unpublish, 'enabled');
      await expectMenuItem(rolePage, actions.discard, 'absent');
      await roleContext.close();

      const scoped = await writeApi(request, token, API_PATHS.API_TOKENS, {
        name: `qc-lifecycle-limited-${RUN_ID}`,
        scope: { permissions: [READ_ROW, LIMITED_UPDATE_ROW] },
      });
      expect(scoped.status()).toBe(HTTP.CREATED);
      const created = (await scoped.json()) as { id: string; token: string };
      const discard = await writeApi(
        request,
        created.token,
        API_PATHS.collectionDocumentDiscard(PAGE_CV_A_SLUG, draft.documentId),
        { expectedVersion: draft.version },
      );
      expect(discard.status()).toBe(HTTP.FORBIDDEN);
      await request.post(apiUrl(`${API_PATHS.API_TOKENS}/${created.id}/revoke`), {
        headers: bearer(token),
      });
    });

    test('a reviewer-like read-only role sees no lifecycle action', async ({
      browser,
      request,
    }) => {
      const draft = await createDraft(request, token, `${FIRST} readonly`);
      const roleContext = await browser.newContext();
      const rolePage = await roleContext.newPage();
      await signInAsOwnerWithRole(rolePage, 'guest');
      await openEdit(rolePage, draft.documentId);
      await expect(button(rolePage, actions.publish)).toHaveCount(0);
      await expect(moreActions(rolePage)).toHaveCount(0);
      await roleContext.close();
    });

    test('the owner sees all four actions on a Modified document', async ({ request }) => {
      const draft = await createDraft(request, token, `${FIRST} all four`);
      await writeApi(
        request,
        token,
        API_PATHS.collectionDocumentPublish(PAGE_CV_A_SLUG, draft.documentId),
        {
          expectedVersion: draft.version,
        },
      );
      await openEdit(page, draft.documentId);
      await page.getByLabel(NAME_LABEL).fill(`${FIRST} all four edited`);
      await button(page, copy.save).click();
      await expect(badge(page, states.modified)).toBeVisible();
      for (const name of [copy.save, actions.publish, actions.moreActions]) {
        await expect(button(page, name)).toBeVisible();
      }
      await expectMenuItem(page, actions.unpublish, 'enabled');
      await expectMenuItem(page, actions.discard, 'enabled');
    });

    test('focus returns to the trigger after a confirm dialog closes (Cancel and Escape)', async ({
      request,
    }) => {
      const draft = await createDraft(request, token, `${FIRST} focus`);
      await writeApi(
        request,
        token,
        API_PATHS.collectionDocumentPublish(PAGE_CV_A_SLUG, draft.documentId),
        {
          expectedVersion: draft.version,
        },
      );
      await openEdit(page, draft.documentId);
      const trigger = moreActions(page);
      const dialog = page.getByRole('dialog', { name: actions.unpublishDialog.title });
      await clickMenuItem(page, actions.unpublish);
      await dialog.getByRole('button', { name: actions.unpublishDialog.cancel }).click();
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
      await clickMenuItem(page, actions.unpublish);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
    });
  },
);

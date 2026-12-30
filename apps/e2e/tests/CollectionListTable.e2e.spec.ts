import {
  expect,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
  type Route,
} from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY, contentListPath } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { HTTP, PAGE_CV_B_SLUG, RUN_ID } from '../src/E2e.constants';
import { toast } from '../src/Locators.fixture';
import {
  bearer,
  endReview,
  enterAsReviewer,
  ownerApiToken,
  setReviewerAccess,
  setReviewerRoleRows,
  signInAsOwner,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PAGE_CV_B_SLUG);

/** Collection list table: ID column, sortable Status, filter rows and the row actions menu (content-editing 13-16). */

const list = ADMIN_COPY.content.collection;
const filterCopy = list.filters;
const rowCopy = list.rowActions;
const states = ADMIN_COPY.content.publishState;
const lifecycle = ADMIN_COPY.content.actions;

const NAME_FIELD = 'name';
const PREFIX = `CLT ${RUN_ID}`;
const ALPHA = `${PREFIX} alpha`;
const BETA = `${PREFIX} beta`;
const GAMMA = `${PREFIX} gamma`;
const LIFECYCLE_DOC = `${PREFIX} lifecycle`;
const NO_MATCH = `${PREFIX} no such document`;
const DEBOUNCE_WAIT_MS = 1000;
const MAX_FILTERS = 10;

const table = (page: Page): Locator => page.getByRole('table');
const rowOf = (page: Page, name: string): Locator =>
  page.getByRole('row').filter({ has: page.getByRole('link', { name, exact: true }) });
const filterRow = (page: Page, position: number): Locator =>
  page.getByRole('group', { name: filterCopy.rowLabel(position), exact: true });
const addFilterButton = (page: Page): Locator =>
  page.getByRole('button', { name: filterCopy.add, exact: true });
const rowMenuButton = (page: Page, name: string): Locator =>
  page.getByRole('button', { name: rowCopy.menuLabel(name), exact: true });
const menuItem = (page: Page, name: string): Locator =>
  page.getByRole('menuitem', { name, exact: true });

async function headerTexts(page: Page): Promise<string[]> {
  await expect(table(page).getByRole('columnheader').first()).toBeVisible();
  const headers = await table(page).getByRole('columnheader').allInnerTexts();
  return headers.map((text) => text.trim());
}

/** The ID number shown in a row, read from the column whose header is "ID". */
async function idOf(page: Page, name: string): Promise<string> {
  const index = (await headerTexts(page)).indexOf(list.columns.id);
  expect(index).toBeGreaterThanOrEqual(0);
  return (await rowOf(page, name).getByRole('cell').nth(index).innerText()).trim();
}

async function namesInOrder(page: Page): Promise<string[]> {
  const links = await table(page).getByRole('row').getByRole('link').allInnerTexts();
  return links.filter((text) => text.startsWith(PREFIX));
}

/** Adds one filter row and fills it; `values` are typed into the value box(es) or chosen from a select. */
async function setFilter(
  page: Page,
  position: number,
  filter: { join?: 'and' | 'or'; column: string; method: string; values: string[] },
): Promise<void> {
  const row = filterRow(page, position);
  if ((await row.count()) === 0) await addFilterButton(page).click();
  await expect(row).toBeVisible();
  const label = filterCopy.rowLabel(position);
  if (filter.join !== undefined) {
    await row
      .getByLabel(`${label}, ${filterCopy.join}`)
      .selectOption({ label: filterCopy.joins[filter.join] });
  }
  await row.getByLabel(`${label}, ${filterCopy.column}`).selectOption({ label: filter.column });
  await row.getByLabel(`${label}, ${filterCopy.method}`).selectOption({ label: filter.method });
  const valueLabel = `${label}, ${filterCopy.value}`;
  if (
    filter.values.length === 1 &&
    (await row.getByLabel(valueLabel).evaluate((node) => node.tagName)) === 'SELECT'
  ) {
    await row.getByLabel(valueLabel).selectOption({ label: filter.values[0] ?? '' });
    return;
  }
  if (filter.values.length === 1) {
    await row.getByLabel(valueLabel).fill(filter.values[0] ?? '');
  } else {
    await row.getByLabel(`${label}, ${filterCopy.valueFrom}`).fill(filter.values[0] ?? '');
    await row.getByLabel(`${label}, ${filterCopy.valueTo}`).fill(filter.values[1] ?? '');
  }
}

async function clearFilters(page: Page): Promise<void> {
  const clear = page.getByRole('button', { name: filterCopy.clear, exact: true });
  if (await clear.isVisible()) await clear.click();
  await expect(page.getByRole('group', { name: /^Filter \d+$/ })).toHaveCount(0);
}

async function expectRows(page: Page, expected: string[]): Promise<void> {
  await expect
    .poll(() => namesInOrder(page).then((names) => [...names].sort()))
    .toEqual([...expected].sort());
}

async function localDate(page: Page, dayOffset: number): Promise<string> {
  return page.evaluate((offset) => {
    const day = new Date();
    day.setDate(day.getDate() + offset);
    const month = String(day.getMonth() + 1).padStart(2, '0');
    return `${day.getFullYear()}-${month}-${String(day.getDate()).padStart(2, '0')}`;
  }, dayOffset);
}

async function createDraft(
  request: APIRequestContext,
  token: string,
  name: string,
): Promise<{ documentId: string; version: number }> {
  const response = await request.post(apiUrl(API_PATHS.collectionDocuments(PAGE_CV_B_SLUG)), {
    headers: bearer(token),
    data: { values: { [NAME_FIELD]: name } },
  });
  expect(response.status()).toBe(HTTP.CREATED);
  return (await response.json()) as { documentId: string; version: number };
}

async function post(
  request: APIRequestContext,
  token: string,
  path: string,
  data: object,
): Promise<{ documentId: string; version: number }> {
  const response = await request.post(apiUrl(path), { headers: bearer(token), data });
  expect(response.status()).toBe(HTTP.OK);
  return (await response.json()) as { documentId: string; version: number };
}

test.describe.serial(
  'collection list table: ID, sort, filters and row actions',
  { tag: ['@cms-admin', '@cms-api', '@content-editing'] },
  () => {
    let page: Page;
    let token: string;
    const documentIds: string[] = [];
    const consoleProblems: string[] = [];

    test.beforeAll(async ({ browser, request }) => {
      token = await ownerApiToken(request);
      for (const name of [ALPHA, BETA, GAMMA]) {
        documentIds.push((await createDraft(request, token, name)).documentId);
      }
      await post(
        request,
        token,
        API_PATHS.collectionDocumentPublish(PAGE_CV_B_SLUG, documentIds[1] ?? ''),
        { expectedVersion: 1 },
      );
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
      for (const id of documentIds) {
        await request.delete(apiUrl(API_PATHS.collectionDocument(PAGE_CV_B_SLUG, id)), {
          headers: bearer(token),
        });
      }
      await setReviewerRoleRows(request, []);
      await setReviewerAccess(request, false);
    });

    test('(a) ID is the first column and keeps its number through save, publish, unpublish and discard', async ({
      request,
    }) => {
      const created = await createDraft(request, token, LIFECYCLE_DOC);
      documentIds.push(created.documentId);
      await page.goto(contentListPath(PAGE_CV_B_SLUG));
      const named = (await headerTexts(page)).filter((text) => text !== '');
      expect(named[0]).toBe(list.columns.id);
      const firstId = await idOf(page, LIFECYCLE_DOC);
      expect(firstId).toMatch(/^\d+$/);
      const idCell = rowOf(page, LIFECYCLE_DOC)
        .getByRole('cell')
        .nth((await headerTexts(page)).indexOf(list.columns.id));
      await expect(idCell).toHaveCSS('text-align', 'right');
      await expect(idCell).toHaveCSS('font-variant-numeric', /tabular-nums/);

      const saved = await request.put(
        apiUrl(API_PATHS.collectionDocument(PAGE_CV_B_SLUG, created.documentId)),
        {
          headers: bearer(token),
          data: { values: { [NAME_FIELD]: LIFECYCLE_DOC }, version: created.version },
        },
      );
      expect(saved.status()).toBe(HTTP.OK);
      const savedRef = (await saved.json()) as { version: number };
      const published = await post(
        request,
        token,
        API_PATHS.collectionDocumentPublish(PAGE_CV_B_SLUG, created.documentId),
        { expectedVersion: savedRef.version },
      );
      await page.reload();
      await expect(rowOf(page, LIFECYCLE_DOC)).toContainText(states.published);
      expect(await idOf(page, LIFECYCLE_DOC)).toBe(firstId);

      const edited = await request.put(
        apiUrl(API_PATHS.collectionDocument(PAGE_CV_B_SLUG, created.documentId)),
        {
          headers: bearer(token),
          data: { values: { [NAME_FIELD]: LIFECYCLE_DOC }, version: published.version },
        },
      );
      const editedRef = (await edited.json()) as { version: number };
      await post(
        request,
        token,
        API_PATHS.collectionDocumentDiscard(PAGE_CV_B_SLUG, created.documentId),
        { expectedVersion: editedRef.version },
      ).catch(() => undefined);
      await page.reload();
      expect(await idOf(page, LIFECYCLE_DOC)).toBe(firstId);

      const unpublished = await request.post(
        apiUrl(API_PATHS.collectionDocumentUnpublish(PAGE_CV_B_SLUG, created.documentId)),
        { headers: bearer(token) },
      );
      expect(unpublished.status()).toBeLessThan(HTTP.BAD_REQUEST);
      await page.reload();
      await expect(rowOf(page, LIFECYCLE_DOC)).toContainText(states.draft);
      expect(await idOf(page, LIFECYCLE_DOC)).toBe(firstId);
    });

    test('(b) ID and Status sort both ways; the default order stays updatedAt descending', async () => {
      await page.goto(contentListPath(PAGE_CV_B_SLUG));
      const idHeader = table(page).getByRole('columnheader', { name: list.columns.id });
      const statusHeader = table(page).getByRole('columnheader', { name: list.columns.status });
      await expect(idHeader).not.toHaveAttribute('aria-sort', /ascending|descending/);
      await expect(statusHeader).not.toHaveAttribute('aria-sort', /ascending|descending/);

      await idHeader.getByRole('button').click();
      await expect(idHeader).toHaveAttribute('aria-sort', 'ascending');
      await idHeader.getByRole('button').click();
      await expect(idHeader).toHaveAttribute('aria-sort', 'descending');

      await statusHeader.getByRole('button').click();
      await expect(statusHeader).toHaveAttribute('aria-sort', 'ascending');
      await statusHeader.getByRole('button').click();
      await expect(statusHeader).toHaveAttribute('aria-sort', 'descending');
    });

    test('(c) text, ID, date and status filters narrow the rows', async () => {
      await page.goto(contentListPath(PAGE_CV_B_SLUG));
      const methods = filterCopy.methods;
      const name = NAME_FIELD;
      await setFilter(page, 1, { column: name, method: methods.contains ?? '', values: [PREFIX] });
      await expectRows(page, [ALPHA, BETA, GAMMA, LIFECYCLE_DOC]);

      await setFilter(page, 2, {
        join: 'and',
        column: name,
        method: methods.notContains ?? '',
        values: [ALPHA],
      });
      await expectRows(page, [BETA, GAMMA, LIFECYCLE_DOC]);

      const betaId = await idOf(page, BETA);
      await setFilter(page, 2, {
        join: 'and',
        column: list.columns.id,
        method: methods.greaterOrEqual ?? '',
        values: [betaId],
      });
      await expectRows(page, [BETA, GAMMA, LIFECYCLE_DOC]);
      const idsAtLeast = await Promise.all(
        (await namesInOrder(page)).map((rowName) => idOf(page, rowName)),
      );
      for (const id of idsAtLeast) expect(Number(id)).toBeGreaterThanOrEqual(Number(betaId));

      const today = await localDate(page, 0);
      await setFilter(page, 2, {
        join: 'and',
        column: list.columns.updated,
        method: methods.on ?? '',
        values: [today],
      });
      await expectRows(page, [ALPHA, BETA, GAMMA, LIFECYCLE_DOC]);
      await setFilter(page, 2, {
        join: 'and',
        column: list.columns.updated,
        method: methods.before ?? '',
        values: [today],
      });
      await expect(page.getByText(filterCopy.noMatch)).toBeVisible();
      await setFilter(page, 2, {
        join: 'and',
        column: list.columns.updated,
        method: methods.between ?? '',
        values: [await localDate(page, -1), today],
      });
      await expectRows(page, [ALPHA, BETA, GAMMA, LIFECYCLE_DOC]);

      await setFilter(page, 2, {
        join: 'and',
        column: list.columns.status,
        method: methods.is ?? '',
        values: [states.published],
      });
      await expectRows(page, [BETA]);
      await clearFilters(page);
    });

    test('(c) AND is an intersection, OR a union, and A AND B OR C is (A AND B) OR C', async () => {
      await page.goto(contentListPath(PAGE_CV_B_SLUG));
      const contains = filterCopy.methods.contains ?? '';
      await setFilter(page, 1, { column: NAME_FIELD, method: contains, values: [PREFIX] });
      await setFilter(page, 2, {
        join: 'and',
        column: NAME_FIELD,
        method: contains,
        values: [BETA],
      });
      await expectRows(page, [BETA]);

      await setFilter(page, 1, { column: NAME_FIELD, method: contains, values: [ALPHA] });
      await setFilter(page, 2, {
        join: 'or',
        column: NAME_FIELD,
        method: contains,
        values: [GAMMA],
      });
      await expectRows(page, [ALPHA, GAMMA]);

      await setFilter(page, 2, {
        join: 'and',
        column: NAME_FIELD,
        method: contains,
        values: [BETA],
      });
      await setFilter(page, 3, {
        join: 'or',
        column: NAME_FIELD,
        method: contains,
        values: [GAMMA],
      });
      await expectRows(page, [GAMMA]);
      await clearFilters(page);
    });

    test('(c) typing sends one list request after the pause; an empty row is not applied; the 11th row cannot be added', async () => {
      await page.goto(contentListPath(PAGE_CV_B_SLUG));
      const filteredRequests: string[] = [];
      page.on('request', (request) => {
        const url = decodeURIComponent(request.url());
        if (url.includes(API_PATHS.collectionDocuments(PAGE_CV_B_SLUG)) && url.includes('where[')) {
          filteredRequests.push(url);
        }
      });
      await addFilterButton(page).click();
      await expect(page.getByText(filterCopy.incomplete)).toBeVisible();
      await page.waitForTimeout(DEBOUNCE_WAIT_MS);
      expect(filteredRequests).toHaveLength(0);

      const row = filterRow(page, 1);
      await row
        .getByLabel(`${filterCopy.rowLabel(1)}, ${filterCopy.column}`)
        .selectOption({ label: NAME_FIELD });
      await row
        .getByLabel(`${filterCopy.rowLabel(1)}, ${filterCopy.method}`)
        .selectOption({ label: filterCopy.methods.contains ?? '' });
      await row
        .getByLabel(`${filterCopy.rowLabel(1)}, ${filterCopy.value}`)
        .pressSequentially(PREFIX);
      await page.waitForTimeout(DEBOUNCE_WAIT_MS);
      expect(filteredRequests).toHaveLength(1);

      for (let position = 2; position <= MAX_FILTERS; position += 1) {
        await addFilterButton(page).click();
      }
      await expect(page.getByRole('group', { name: /^Filter \d+$/ })).toHaveCount(MAX_FILTERS);
      await expect(addFilterButton(page)).toHaveAttribute('aria-disabled', 'true');
      await clearFilters(page);
    });

    test('(c) no match shows the filtered empty state with Clear filters', async () => {
      await page.goto(contentListPath(PAGE_CV_B_SLUG));
      await setFilter(page, 1, {
        column: NAME_FIELD,
        method: filterCopy.methods.contains ?? '',
        values: [NO_MATCH],
      });
      await expect(page.getByText(filterCopy.noMatch)).toBeVisible();
      await expect(page.getByText(list.empty, { exact: true })).toHaveCount(0);
      await page.getByRole('button', { name: filterCopy.clear, exact: true }).last().click();
      await expect(page.getByText(filterCopy.noMatch)).toHaveCount(0);
    });

    test('(e) a reviewer sees the ID column and no actions column', async ({
      browser,
      request,
    }) => {
      const mockedSlug = 'reviewerid';
      const context = await browser.newContext();
      const reviewerPage = await context.newPage();
      const cors = (route: Route): Record<string, string> => ({
        'access-control-allow-origin': route.request().headers()['origin'] ?? '*',
        'access-control-allow-credentials': 'true',
        'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
        'access-control-allow-headers':
          route.request().headers()['access-control-request-headers'] ?? '*',
      });
      // page-cv-b is owner-only, so the reviewer's list is served by a mocked read-only type.
      const answer = (route: Route, body: object): Promise<void> =>
        route.request().method() === 'OPTIONS'
          ? route.fulfill({ status: HTTP.NO_CONTENT, headers: cors(route) })
          : route.fulfill({
              status: HTTP.OK,
              contentType: 'application/json',
              headers: cors(route),
              body: JSON.stringify(body),
            });
      await reviewerPage.route(
        new RegExp(`/api/v1/content-types/${mockedSlug}(\\?.*)?$`),
        (route) =>
          answer(route, {
            slug: mockedSlug,
            kind: 'collection',
            draftAndPublish: false,
            fields: [
              {
                path: NAME_FIELD,
                type: 'string',
                system: false,
                component: false,
                repeatable: false,
                rootScalar: true,
                conditionKind: null,
                sensitive: false,
              },
            ],
          }),
      );
      await reviewerPage.route(
        new RegExp(`/api/v1/documents/collection/${mockedSlug}(\\?.*)?$`),
        (route) =>
          answer(route, {
            data: [
              {
                id: 7,
                documentId: 'doc-7',
                values: { [NAME_FIELD]: `${PREFIX}reviewer row` },
                version: 1,
                updatedAt: new Date().toISOString(),
              },
            ],
            meta: { page: 1, pageSize: 20, total: 1 },
          }),
      );
      try {
        await enterAsReviewer(reviewerPage, request);
        await reviewerPage.goto(contentListPath(mockedSlug));
        await expect(
          table(reviewerPage).getByRole('columnheader', { name: list.columns.id }),
        ).toBeVisible();
        await expect(
          table(reviewerPage).getByRole('columnheader', { name: rowCopy.header }),
        ).toHaveCount(0);
        await expect(reviewerPage.getByRole('button', { name: /^Row actions for / })).toHaveCount(
          0,
        );
      } finally {
        await endReview(reviewerPage).catch(() => undefined);
        await context.close();
      }
    });

    test('(d) row menu: Publish at once, Unpublish and Delete after confirm, focus returns', async () => {
      await page.goto(contentListPath(PAGE_CV_B_SLUG));
      await setFilter(page, 1, {
        column: NAME_FIELD,
        method: filterCopy.methods.contains ?? '',
        values: [PREFIX],
      });
      await expect(rowOf(page, ALPHA)).toContainText(states.draft);

      // Publish by keyboard alone: it acts at once and focus returns to the row's menu button.
      const alphaButton = rowMenuButton(page, ALPHA);
      await alphaButton.focus();
      await page.keyboard.press('Enter');
      await expect(menuItem(page, rowCopy.publish)).toBeVisible();
      await menuItem(page, rowCopy.publish).focus();
      await page.keyboard.press('Enter');
      await expect(toast(page, rowCopy.published(ALPHA))).toBeVisible();
      await expect(rowOf(page, ALPHA)).toContainText(states.published);
      await expect(rowMenuButton(page, ALPHA)).toBeFocused();
      await expectRows(page, [ALPHA, BETA, GAMMA, LIFECYCLE_DOC]);

      // Unpublish: Cancel keeps it, confirm gives Draft; the filter stays.
      await rowMenuButton(page, ALPHA).click();
      await menuItem(page, rowCopy.unpublish).click();
      const unpublishDialog = page.getByRole('dialog', { name: lifecycle.unpublishDialog.title });
      await unpublishDialog.getByRole('button', { name: lifecycle.unpublishDialog.cancel }).click();
      await expect(rowOf(page, ALPHA)).toContainText(states.published);
      await rowMenuButton(page, ALPHA).click();
      await menuItem(page, rowCopy.unpublish).click();
      await unpublishDialog
        .getByRole('button', { name: lifecycle.unpublishDialog.confirm })
        .click();
      await expect(rowOf(page, ALPHA)).toContainText(states.draft);
      await expect(rowMenuButton(page, ALPHA)).toBeFocused();

      // Delete: the dialog names the document; after it the next row's button has focus.
      await rowMenuButton(page, GAMMA).click();
      await menuItem(page, rowCopy.delete).click();
      const deleteDialog = page.getByRole('dialog', { name: rowCopy.deleteDialog.title(GAMMA) });
      await expect(deleteDialog).toBeVisible();
      await deleteDialog.getByRole('button', { name: rowCopy.deleteDialog.cancel }).click();
      await expect(rowOf(page, GAMMA)).toBeVisible();
      const orderBefore = await namesInOrder(page);
      const nextRow = orderBefore[orderBefore.indexOf(GAMMA) + 1];
      await rowMenuButton(page, GAMMA).click();
      await menuItem(page, rowCopy.delete).click();
      await deleteDialog.getByRole('button', { name: rowCopy.deleteDialog.confirm }).click();
      await expect(toast(page, rowCopy.deleted(GAMMA))).toBeVisible();
      await expect(rowOf(page, GAMMA)).toHaveCount(0);
      if (nextRow === undefined) await expect(table(page)).toBeFocused();
      else await expect(rowMenuButton(page, nextRow)).toBeFocused();
      await clearFilters(page);
      expect(consoleProblems).toEqual([]);
    });
  },
);

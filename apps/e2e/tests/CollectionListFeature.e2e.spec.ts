import { expect, test, type Locator, type Page, type Request } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY, contentListPath } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { HTTP, PAGE_CV_A_SLUG, RUN_ID } from '../src/E2e.constants';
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
skipWithoutContentTypes(PAGE_CV_A_SLUG);

/** Collection list feature, end to end: pager, query and table UI together, for owner and reviewer (collection-list-table CLF-1..CLF-8). */

const list = ADMIN_COPY.content.collection;
const filterCopy = list.filters;
const rowCopy = list.rowActions;
const states = ADMIN_COPY.content.publishState;
const paging = ADMIN_COPY.common.pagination;

const NAME_FIELD = 'name';
const PREFIX = `CLF ${RUN_ID}`;
const DOC_COUNT = 23;
const PAGE_SIZE = 10;
const REVIEWER_MAX_SIZE = 50;
const NARROW_WIDTH = 500;
const NARROW_HEIGHT = 900;
const DEBOUNCE_WAIT_MS = 1000;
const VOCAB_SLUG = 'en-vocab';
const VOCAB_COLUMN = 'word';
const REVIEWER_DOC_COUNT = 13;
const REVIEWER_TEST_TIMEOUT_MS = 120_000;
const SIGNED_OUT_PROBES = [API_PATHS.AUTH.REFRESH, API_PATHS.REVIEWER.PASS_TOKEN];
const OTHER_TABLES = ['/audit-logs', '/accounts', '/api-tokens'] as const;

const docName = (position: number): string => `${PREFIX} ${String(position).padStart(2, '0')}`;
const listPathOf = (slug: string): RegExp =>
  new RegExp(`${API_PATHS.collectionDocuments(slug)}(\\?|$)`);
const LIST_PATH = listPathOf(PAGE_CV_A_SLUG);

const table = (page: Page): Locator => page.getByRole('table');
const pager = (page: Page): Locator =>
  page.getByRole('navigation', { name: list.pagination.label });
const rowOf = (page: Page, name: string): Locator =>
  page.getByRole('row').filter({ has: page.getByRole('link', { name, exact: true }) });
const filterRow = (page: Page, position: number): Locator =>
  page.getByRole('group', { name: filterCopy.rowLabel(position), exact: true });
const rowMenuButton = (page: Page, name: string): Locator =>
  page.getByRole('button', { name: rowCopy.menuLabel(name), exact: true });

async function visibleNames(page: Page): Promise<string[]> {
  const links = await table(page).getByRole('row').getByRole('link').allInnerTexts();
  return links.filter((text) => text.startsWith(PREFIX));
}

async function addFilter(
  page: Page,
  position: number,
  filter: { join?: 'and' | 'or'; column: string; method: string; values: string[] },
): Promise<void> {
  const row = filterRow(page, position);
  if ((await row.count()) === 0) {
    await page.getByRole('button', { name: filterCopy.add, exact: true }).click();
  }
  await expect(row).toBeVisible();
  const label = filterCopy.rowLabel(position);
  if (filter.join !== undefined) {
    await row
      .getByLabel(`${label}, ${filterCopy.join}`)
      .selectOption({ label: filterCopy.joins[filter.join] });
  }
  await row.getByLabel(`${label}, ${filterCopy.column}`).selectOption({ label: filter.column });
  await row.getByLabel(`${label}, ${filterCopy.method}`).selectOption({ label: filter.method });
  if (filter.values.length === 1) {
    await row.getByLabel(`${label}, ${filterCopy.value}`).fill(filter.values[0] ?? '');
  } else {
    await row.getByLabel(`${label}, ${filterCopy.valueFrom}`).fill(filter.values[0] ?? '');
    await row.getByLabel(`${label}, ${filterCopy.valueTo}`).fill(filter.values[1] ?? '');
  }
}

const listParams = (request: Request): URLSearchParams => new URL(request.url()).searchParams;
const hasKeyWith = (params: URLSearchParams, part: string): boolean =>
  [...params.keys()].some((key) => key.includes(part));

test.describe.serial(
  'collection list feature: pager, query and table UI together',
  { tag: ['@cms-admin', '@cms-api', '@content-editing'] },
  () => {
    let page: Page;
    let token: string;
    const documentIds: string[] = [];
    const vocabIds: string[] = [];
    const problems: string[] = [];
    const listRequests: Request[] = [];

    test.beforeAll(async ({ browser, request }) => {
      token = await ownerApiToken(request);
      for (let position = 1; position <= DOC_COUNT; position += 1) {
        const created = await request.post(apiUrl(API_PATHS.collectionDocuments(PAGE_CV_A_SLUG)), {
          headers: bearer(token),
          data: { values: { [NAME_FIELD]: docName(position) } },
        });
        expect(created.status()).toBe(HTTP.CREATED);
        documentIds.push(((await created.json()) as { documentId: string }).documentId);
      }
      page = await (await browser.newContext()).newPage();
      page.on('console', (message) => {
        if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
          problems.push(`console: ${message.text()}`);
        }
      });
      page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
      page.on('response', (response) => {
        // The signed-out sign-in page probes for a session and a reviewer pass and gets 401 by design.
        const isSignedOutProbe = SIGNED_OUT_PROBES.some((path) => response.url().endsWith(path));
        if (response.status() >= HTTP.BAD_REQUEST && !isSignedOutProbe) {
          problems.push(`${response.status()} ${response.request().method()} ${response.url()}`);
        }
      });
      page.on('request', (seen) => {
        if (seen.method() === 'GET' && LIST_PATH.test(seen.url())) listRequests.push(seen);
      });
      await signInAsOwner(page);
    });

    test.afterAll(async ({ request }) => {
      await page.context().close();
      for (const id of documentIds) {
        await request.delete(apiUrl(API_PATHS.collectionDocument(PAGE_CV_A_SLUG, id)), {
          headers: bearer(token),
        });
      }
      for (const id of vocabIds) {
        await request.delete(apiUrl(API_PATHS.collectionDocument(VOCAB_SLUG, id)), {
          headers: bearer(token),
        });
      }
      await setReviewerRoleRows(request, []);
      await setReviewerAccess(request, false);
    });

    test('CLF-1/2: size, page, an OR group and a Status sort go to one list request and the answer matches', async () => {
      await page.goto(contentListPath(PAGE_CV_A_SLUG));
      await expect(table(page).getByRole('columnheader', { name: list.columns.id })).toBeVisible();
      const named = (await table(page).getByRole('columnheader').allInnerTexts())
        .map((text) => text.trim())
        .filter((text) => text !== '');
      expect(named[0]).toBe(list.columns.id);

      await pager(page).getByLabel(paging.rowsPerPage).selectOption(String(PAGE_SIZE));
      await addFilter(page, 1, {
        column: NAME_FIELD,
        method: filterCopy.methods.contains ?? '',
        values: [docName(1)],
      });
      // The documents were created one after another, so their IDs follow each other.
      const idColumn = (await table(page).getByRole('columnheader').allInnerTexts())
        .map((text) => text.trim())
        .indexOf(list.columns.id);
      const firstId = Number(
        (await rowOf(page, docName(1)).getByRole('cell').nth(idColumn).innerText()).trim(),
      );
      const idOfDoc = (position: number): number => firstId + position - 1;
      await filterRow(page, 1)
        .getByLabel(`${filterCopy.rowLabel(1)}, ${filterCopy.value}`)
        .fill(`${PREFIX} 0`);
      await addFilter(page, 2, {
        join: 'or',
        column: list.columns.id,
        method: filterCopy.methods.greaterOrEqual ?? '',
        values: [String(idOfDoc(20))],
      });
      await addFilter(page, 3, {
        join: 'and',
        column: list.columns.id,
        method: filterCopy.methods.lessOrEqual ?? '',
        values: [String(idOfDoc(22))],
      });
      // 01..09 plus 20..22 is 12 documents: 10 on page 1 and 2 on page 2.
      await expect(pager(page)).toContainText(paging.range(1, PAGE_SIZE, 12));
      await expect(pager(page)).toContainText(paging.pageOf(2));

      await pager(page).getByLabel(paging.page, { exact: true }).selectOption('2');
      await expect(pager(page)).toContainText(paging.range(11, 12, 12));
      expect(await visibleNames(page)).toHaveLength(2);

      // A filter change returns to page 1 and keeps the size.
      await filterRow(page, 3)
        .getByLabel(`${filterCopy.rowLabel(3)}, ${filterCopy.value}`)
        .fill(String(idOfDoc(21)));
      await expect(pager(page)).toContainText(paging.range(1, PAGE_SIZE, 11));
      const afterFilter = listParams(listRequests.at(-1) as Request);
      expect(afterFilter.get('page') ?? '1').toBe('1');
      expect(afterFilter.get('pageSize')).toBe(String(PAGE_SIZE));

      // A sort keeps the filter and the size.
      const statusHeader = table(page).getByRole('columnheader', { name: list.columns.status });
      await statusHeader.getByRole('button').click();
      await expect(statusHeader).toHaveAttribute('aria-sort', 'ascending');
      // The header turns at once; the request follows it.
      await expect
        .poll(() => listParams(listRequests.at(-1) as Request).get('sort') ?? '')
        .toContain('publishState');
      const afterSort = listParams(listRequests.at(-1) as Request);
      expect(afterSort.get('pageSize')).toBe(String(PAGE_SIZE));
      expect(hasKeyWith(afterSort, 'where')).toBe(true);
      expect(hasKeyWith(afterSort, 'join')).toBe(true);
      await expect(pager(page)).toContainText(paging.range(1, PAGE_SIZE, 11));

      // Next keeps filter and sort.
      await pager(page).getByRole('button', { name: paging.next }).click();
      await expect(pager(page)).toContainText(paging.range(11, 11, 11));
      const nextParams = listParams(listRequests.at(-1) as Request);
      expect(nextParams.get('page') ?? '1').toBe('2');
      expect(hasKeyWith(nextParams, 'where')).toBe(true);
      expect(nextParams.get('sort') ?? '').toContain('publishState');
      console.log(
        `CLF list request: ${decodeURIComponent((listRequests.at(-1) as Request).url())}`,
      );
    });

    test('CLF-4/3: a row action on page 2 keeps filter, sort, size and page; the last row of the last page steps back', async () => {
      // Page 2 holds one row (11 filtered documents, size 10), sorted by Status.
      const [onSecondPage] = await visibleNames(page);
      expect(onSecondPage).toBeDefined();
      const name = onSecondPage as string;
      const idBefore = (await rowOf(page, name).getByRole('cell').nth(0).innerText()).trim();

      await rowMenuButton(page, name).click();
      await page.getByRole('menuitem', { name: rowCopy.publish, exact: true }).click();
      await expect(rowOf(page, name)).toContainText(states.published);
      const refreshed = listParams(listRequests.at(-1) as Request);
      expect(refreshed.get('page') ?? '1').toBe('2');
      expect(refreshed.get('pageSize')).toBe(String(PAGE_SIZE));
      expect(hasKeyWith(refreshed, 'where')).toBe(true);
      expect(refreshed.get('sort') ?? '').toContain('publishState');
      expect((await rowOf(page, name).getByRole('cell').nth(0).innerText()).trim()).toBe(idBefore);
      // The published row sorts last by Status, so it stays on the last page.
      await expect(pager(page)).toContainText('of 2 pages');

      // Delete the only row of the last page: the list steps back to page 1, not an empty page.
      await rowMenuButton(page, name).click();
      await page.getByRole('menuitem', { name: rowCopy.delete, exact: true }).click();
      await page
        .getByRole('dialog', { name: rowCopy.deleteDialog.title(name) })
        .getByRole('button', { name: rowCopy.deleteDialog.confirm })
        .click();
      await expect(rowOf(page, name)).toHaveCount(0);
      await expect(page.getByText(list.empty, { exact: true })).toHaveCount(0);
      await expect.poll(async () => (await visibleNames(page)).length).toBe(PAGE_SIZE);
      await expect(pager(page)).toContainText(paging.range(1, PAGE_SIZE, PAGE_SIZE));
      await expect(pager(page)).toContainText(paging.pageOf(1));
    });

    test('CLF-3: no match shows the empty state and a pager that does not mislead; Clear filters restores page 1 and the size', async () => {
      await page.getByRole('button', { name: filterCopy.clear, exact: true }).last().click();
      await expect(page.getByRole('group', { name: /^Filter \d+$/ })).toHaveCount(0);
      await addFilter(page, 1, {
        column: NAME_FIELD,
        method: filterCopy.methods.contains ?? '',
        values: [`${PREFIX} no such document`],
      });
      await expect(page.getByText(filterCopy.noMatch)).toBeVisible();
      const previous = pager(page).getByRole('button', { name: paging.previous });
      const next = pager(page).getByRole('button', { name: paging.next });
      if ((await pager(page).count()) > 0) {
        await expect(previous).toBeDisabled();
        await expect(next).toBeDisabled();
        await expect(pager(page)).not.toContainText(/[1-9]\d*\u2013\d+ of [1-9]/);
      }
      await page.getByRole('button', { name: filterCopy.clear, exact: true }).last().click();
      await expect(page.getByRole('group', { name: /^Filter \d+$/ })).toHaveCount(0);
      await expect(pager(page).getByLabel(paging.rowsPerPage)).toHaveValue(String(PAGE_SIZE));
      const cleared = listParams(listRequests.at(-1) as Request);
      expect(cleared.get('page') ?? '1').toBe('1');
      expect(cleared.get('pageSize')).toBe(String(PAGE_SIZE));
      expect(hasKeyWith(cleared, 'where')).toBe(false);
    });

    test('CLF-8: the layout fits at 500 px with filters open', async () => {
      await page.setViewportSize({ width: NARROW_WIDTH, height: NARROW_HEIGHT });
      await page.goto(contentListPath(PAGE_CV_A_SLUG));
      await addFilter(page, 1, {
        column: NAME_FIELD,
        method: filterCopy.methods.contains ?? '',
        values: [PREFIX],
      });
      await addFilter(page, 2, {
        join: 'or',
        column: NAME_FIELD,
        method: filterCopy.methods.contains ?? '',
        values: [PREFIX],
      });
      await expect(table(page)).toBeVisible();
      await page.waitForTimeout(DEBOUNCE_WAIT_MS);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      await page.setViewportSize({ width: 1280, height: 800 });
    });

    test('CLF-6: audit logs, accounts and API tokens keep their pager and gain no filter or ID column', async () => {
      for (const path of OTHER_TABLES) {
        const seen: Request[] = [];
        const onRequest = (request: Request): void => {
          if (request.method() === 'GET' && new URL(request.url()).searchParams.has('pageSize')) {
            seen.push(request);
          }
        };
        page.on('request', onRequest);
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByRole('region', { name: filterCopy.heading })).toHaveCount(0);
        await expect(
          page.getByRole('columnheader', { name: list.columns.id, exact: true }),
        ).toHaveCount(0);
        if (path !== '/api-tokens') {
          await expect(page.getByLabel(paging.rowsPerPage)).toHaveCount(1);
          await expect(page.getByRole('button', { name: paging.next })).toHaveCount(1);
          expect(seen.length).toBeGreaterThan(0);
          const params = listParams(seen[0] as Request);
          expect(params.get('page') ?? '1').toBe('1');
          expect(params.has('pageSize')).toBe(true);
        }
        page.off('request', onRequest);
      }
    });

    test('CLF-8: no console error and no failed request during the owner flow', () => {
      expect(problems).toEqual([]);
    });

    test('CLF-5: a reviewer keeps to 50 rows with filters and OR groups, and has no row actions', async ({
      browser,
      request,
    }) => {
      skipWithoutContentTypes(VOCAB_SLUG);
      test.setTimeout(REVIEWER_TEST_TIMEOUT_MS);
      // page-cv-a is owner-only, so the reviewer reads a listable collection: published English Vocabulary.
      const total = REVIEWER_DOC_COUNT;
      for (let position = 1; position <= total; position += 1) {
        const created = await request.post(apiUrl(API_PATHS.collectionDocuments(VOCAB_SLUG)), {
          headers: bearer(token),
          data: {
            values: {
              word: docName(position),
              partOfSpeech: 'noun',
              phonetic: '/x/',
              meaningVi: 'x',
            },
          },
        });
        expect(created.status()).toBe(HTTP.CREATED);
        const documentId = ((await created.json()) as { documentId: string }).documentId;
        vocabIds.push(documentId);
        const published = await request.post(
          apiUrl(API_PATHS.collectionDocumentPublish(VOCAB_SLUG, documentId)),
          { headers: bearer(token), data: { expectedVersion: 1 } },
        );
        expect(published.status()).toBe(HTTP.OK);
      }
      await setReviewerRoleRows(request, [{ subject: VOCAB_SLUG, action: 'read' }]);
      const vocabList = listPathOf(VOCAB_SLUG);
      const context = await browser.newContext();
      const reviewerPage = await context.newPage();
      const reviewerRequests: Request[] = [];
      reviewerPage.on('request', (seen) => {
        if (seen.method() === 'GET' && vocabList.test(seen.url())) reviewerRequests.push(seen);
      });
      try {
        await enterAsReviewer(reviewerPage, request);
        await reviewerPage.goto(contentListPath(VOCAB_SLUG));
        await expect(table(reviewerPage)).toBeVisible();
        const sizes = pager(reviewerPage).getByLabel(paging.rowsPerPage);
        expect(await sizes.locator('option').allInnerTexts()).toEqual(['10', '20', '50']);
        await sizes.selectOption(String(REVIEWER_MAX_SIZE));
        await addFilter(reviewerPage, 1, {
          column: VOCAB_COLUMN,
          method: filterCopy.methods.contains ?? '',
          values: [`${PREFIX} 0`],
        });
        await addFilter(reviewerPage, 2, {
          join: 'or',
          column: VOCAB_COLUMN,
          method: filterCopy.methods.contains ?? '',
          values: [`${PREFIX} 1`],
        });
        // 01..09 and 10..13 are 13 documents.
        await expect(pager(reviewerPage)).toContainText(paging.range(1, total, total));
        for (const seen of reviewerRequests) {
          expect(Number(listParams(seen).get('pageSize') ?? '20')).toBeLessThanOrEqual(
            REVIEWER_MAX_SIZE,
          );
        }
        const last = listParams(reviewerRequests.at(-1) as Request);
        expect(hasKeyWith(last, 'join')).toBe(true);
        expect(last.get('status')).not.toBe('draft');
        await expect(reviewerPage.getByRole('button', { name: /^Row actions for / })).toHaveCount(
          0,
        );
        await expect(
          table(reviewerPage).getByRole('columnheader', { name: rowCopy.header }),
        ).toHaveCount(0);
      } finally {
        await endReview(reviewerPage).catch(() => undefined);
        await context.close();
      }
    });
  },
);

import { expect, test, type Locator, type Page, type Route } from '@playwright/test';

import { ADMIN_COPY, contentListPath } from '../src/Apps.contract';
import { HTTP } from '../src/E2e.constants';
import { signInAsOwner } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

/** ADM-16: every admin list table pages with the shared rows per page, page select and Previous / Next. */

const text = ADMIN_COPY.common.pagination;
const PAGE_SIZES = [10, 20, 50, 100];
const LONG_TOTAL = 130;
const SHORT_TOTAL = 7;
/** Four or more pages at 50 per page, so Next stays enabled on page 3. */
const KEYBOARD_TOTAL = 330;
const FIFTY = 50;
const TWENTY = 20;
const THIRD_PAGE = 3;
const PHONE_WIDTH = 375;
const PHONE_HEIGHT = 800;
const LIST_SLUG = 'pagingpages';

const lastPageOf = (total: number, pageSize: number) => Math.ceil(total / pageSize);

interface Served {
  total: number;
  requests: URL[];
}

const cors = (route: Route): Record<string, string> => ({
  'access-control-allow-origin': route.request().headers()['origin'] ?? '*',
  'access-control-allow-credentials': 'true',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers':
    route.request().headers()['access-control-request-headers'] ?? '*',
});

/** Answers a list request with the slice the request's `page` and `pageSize` ask for out of `served.total` rows. */
async function serveList(
  page: Page,
  pattern: RegExp,
  served: Served,
  makeRow: (index: number) => unknown,
) {
  await page.route(pattern, async (route) => {
    const request = route.request();
    const headers = cors(route);
    if (request.method() === 'OPTIONS') return route.fulfill({ status: HTTP.NO_CONTENT, headers });
    if (request.method() !== 'GET') return route.continue();
    const url = new URL(request.url());
    served.requests.push(url);
    const pageNumber = Number(url.searchParams.get('page') ?? '1');
    const pageSize = Number(url.searchParams.get('pageSize') ?? String(TWENTY));
    const first = (pageNumber - 1) * pageSize;
    const count = Math.max(0, Math.min(pageSize, served.total - first));
    return route.fulfill({
      status: HTTP.OK,
      contentType: 'application/json',
      headers,
      body: JSON.stringify({
        data: Array.from({ length: count }, (_, offset) => makeRow(first + offset)),
        meta: { page: pageNumber, pageSize, total: served.total },
      }),
    });
  });
}

interface Surface {
  name: string;
  navLabel: string;
  /** Registers the stubs and opens the list. */
  open: (page: Page, served: Served) => Promise<void>;
  /** The rows (or cards) of the current page. */
  rows: (page: Page) => Locator;
}

const field = (path: string, type: string) => ({
  path,
  type,
  system: false,
  component: false,
  repeatable: false,
  rootScalar: true,
  conditionKind: null,
  sensitive: false,
});

const SURFACES: Surface[] = [
  {
    name: 'collection list',
    navLabel: ADMIN_COPY.content.collection.pagination.label,
    open: async (page, served) => {
      await page.route(new RegExp(`/api/v1/content-types/${LIST_SLUG}(\\?.*)?$`), (route) =>
        route.request().method() === 'OPTIONS'
          ? route.fulfill({ status: HTTP.NO_CONTENT, headers: cors(route) })
          : route.fulfill({
              status: HTTP.OK,
              contentType: 'application/json',
              headers: cors(route),
              body: JSON.stringify({
                slug: LIST_SLUG,
                kind: 'collection',
                draftAndPublish: false,
                fields: [field('title', 'string')],
              }),
            }),
      );
      await serveList(
        page,
        new RegExp(`/api/v1/documents/collection/${LIST_SLUG}(\\?.*)?$`),
        served,
        (index) => ({
          documentId: `doc-${index}`,
          values: { title: `Row ${index + 1}` },
          version: 1,
          updatedAt: new Date(Date.UTC(2026, 0, 1)).toISOString(),
        }),
      );
      await signInAsOwner(page);
      await page.goto(contentListPath(LIST_SLUG));
    },
    rows: (page) =>
      page
        .getByRole('table')
        .getByRole('row')
        .filter({ has: page.getByRole('cell') }),
  },
  {
    name: 'media library',
    navLabel: ADMIN_COPY.media.pagination.label,
    open: async (page, served) => {
      await serveList(page, /\/api\/v1\/media(\?.*)?$/, served, (index) => ({
        id: crypto.randomUUID(),
        fileName: `paging-${index + 1}.png`,
        mimeType: 'image/png',
        size: 68,
        width: 1,
        height: 1,
        alt: null,
        url: '',
        thumbnailUrl: null,
        isReviewerPreset: false,
        createdAt: new Date().toISOString(),
      }));
      await signInAsOwner(page);
      await page.goto('/media');
    },
    rows: (page) =>
      page.getByRole('list', { name: ADMIN_COPY.media.grid.label }).getByRole('listitem'),
  },
  {
    name: 'accounts',
    navLabel: ADMIN_COPY.access.accounts.pagination.label,
    open: async (page, served) => {
      await serveList(page, /\/api\/v1\/accounts(\?.*)?$/, served, (index) => ({
        id: `account-${index}`,
        email: `paging-${index + 1}@domain.localhost`,
        displayName: `Paging ${index + 1}`,
        status: 'active',
        twoFactorEnabled: false,
        twoFactorMethod: null,
        role: { id: 'role-paging', slug: 'paging', name: 'Paging', rank: 1 },
        createdAt: new Date(Date.UTC(2026, 0, 1)).toISOString(),
        manageable: false,
      }));
      await signInAsOwner(page);
      await page.goto('/accounts');
    },
    rows: (page) =>
      page
        .getByRole('table')
        .getByRole('row')
        .filter({ has: page.getByRole('cell') }),
  },
];

const controls = (page: Page, navLabel: string) => {
  const nav = page.getByRole('navigation', { name: navLabel });
  return {
    nav,
    rowsPerPage: nav.getByLabel(text.rowsPerPage),
    pageSelect: nav.getByLabel(text.page, { exact: true }),
    previous: nav.getByRole('button', { name: text.previous }),
    next: nav.getByRole('button', { name: text.next }),
  };
};

const lastRequest = (served: Served) => served.requests.at(-1);

for (const surface of SURFACES) {
  test.describe(
    `table pagination: ${surface.name}`,
    { tag: ['@cms-admin', '@cms-api', '@content-editing', '@media', '@access-admin'] },
    () => {
      let served: Served;

      test.beforeEach(() => {
        served = { total: LONG_TOTAL, requests: [] };
      });

      test('50 rows per page from page 1, and the range follows', async ({ page }) => {
        await surface.open(page, served);
        const { nav, rowsPerPage, previous, next } = controls(page, surface.navLabel);
        await expect(nav).toBeVisible();

        expect(await rowsPerPage.locator('option').allInnerTexts()).toEqual(PAGE_SIZES.map(String));

        await rowsPerPage.selectOption(String(FIFTY));
        await expect(nav).toContainText(text.range(1, FIFTY, LONG_TOTAL));
        await expect(surface.rows(page)).toHaveCount(FIFTY);
        expect(lastRequest(served)?.searchParams.get('pageSize')).toBe(String(FIFTY));
        // The collection list leaves `page` out of the URL on page 1.
        expect(lastRequest(served)?.searchParams.get('page') ?? '1').toBe('1');
        await expect(previous).toBeDisabled();

        await next.click();
        await expect(nav).toContainText(text.range(FIFTY + 1, FIFTY * 2, LONG_TOTAL));
        await expect(surface.rows(page)).toHaveCount(FIFTY);
      });

      test('page 3 of the page select at 20 per page reads 41-60', async ({ page }) => {
        await surface.open(page, served);
        const { nav, rowsPerPage, pageSelect } = controls(page, surface.navLabel);
        await rowsPerPage.selectOption(String(TWENTY));
        await expect(nav).toContainText(text.range(1, TWENTY, LONG_TOTAL));

        await pageSelect.selectOption(String(THIRD_PAGE));
        await expect(nav).toContainText(
          text.range((THIRD_PAGE - 1) * TWENTY + 1, THIRD_PAGE * TWENTY, LONG_TOTAL),
        );
        await expect(nav).toContainText(text.pageOf(lastPageOf(LONG_TOTAL, TWENTY)));
        await expect(surface.rows(page)).toHaveCount(TWENTY);
        expect(lastRequest(served)?.searchParams.get('page')).toBe(String(THIRD_PAGE));
      });

      test('Previous is disabled on the first page and Next on the last', async ({ page }) => {
        await surface.open(page, served);
        const { nav, rowsPerPage, pageSelect, previous, next } = controls(page, surface.navLabel);
        await rowsPerPage.selectOption(String(FIFTY));
        await expect(previous).toBeDisabled();
        await expect(next).toBeEnabled();

        await pageSelect.selectOption(String(lastPageOf(LONG_TOTAL, FIFTY)));
        await expect(nav).toContainText(text.range(FIFTY * 2 + 1, LONG_TOTAL, LONG_TOTAL));
        await expect(next).toBeDisabled();
        await expect(previous).toBeEnabled();
      });

      test('one page: the page select and both buttons are disabled', async ({ page }) => {
        served.total = SHORT_TOTAL;
        await surface.open(page, served);
        const { nav, rowsPerPage, pageSelect, previous, next } = controls(page, surface.navLabel);
        await expect(nav).toContainText(text.range(1, SHORT_TOTAL, SHORT_TOTAL));
        await expect(nav).toContainText(text.pageOf(1));
        await expect(pageSelect).toBeDisabled();
        await expect(previous).toBeDisabled();
        await expect(next).toBeDisabled();
        await expect(rowsPerPage).toBeEnabled();
      });

      test('the keyboard alone changes rows per page, the page and Previous / Next', async ({
        page,
      }) => {
        served.total = KEYBOARD_TOTAL;
        await surface.open(page, served);
        const { nav, rowsPerPage, pageSelect, previous, next } = controls(page, surface.navLabel);
        await expect(nav).toBeVisible();

        // A size different from the one the page starts on, typed as a whole word the select matches at once.
        const before = Number(await rowsPerPage.inputValue());
        const size = before === TWENTY ? FIFTY : TWENTY;
        await rowsPerPage.focus();
        await page.keyboard.type(String(size));
        await expect(rowsPerPage).toHaveValue(String(size));
        await expect
          .poll(() => lastRequest(served)?.searchParams.get('pageSize'))
          .toBe(String(size));

        await page.keyboard.press('Tab');
        await expect(pageSelect).toBeFocused();
        await page.keyboard.type('2');
        await expect(pageSelect).toHaveValue('2');
        await expect(nav).toContainText(text.range(size + 1, size * 2, KEYBOARD_TOTAL));

        await page.keyboard.press('Tab');
        await expect(previous).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(next).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(nav).toContainText(text.range(size * 2 + 1, size * 3, KEYBOARD_TOTAL));

        await page.keyboard.press('Shift+Tab');
        await expect(previous).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(nav).toContainText(text.range(size + 1, size * 2, KEYBOARD_TOTAL));
      });

      test('at 375 px no part of the pagination overflows the viewport', async ({ page }) => {
        await page.setViewportSize({ width: PHONE_WIDTH, height: PHONE_HEIGHT });
        await surface.open(page, served);
        const { nav, rowsPerPage, pageSelect, previous, next } = controls(page, surface.navLabel);
        await expect(nav).toBeVisible();
        await nav.scrollIntoViewIfNeeded();

        for (const part of [nav, rowsPerPage, pageSelect, previous, next]) {
          const box = await part.boundingBox();
          expect(box).not.toBeNull();
          expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(PHONE_WIDTH);
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    },
  );
}

/** ADM-17 and ADM-20: the shared table while a long list scrolls, reloads and has rows selected. */
test.describe(
  'long collection list',
  { tag: ['@cms-admin', '@cms-api', '@content-editing'] },
  () => {
    const surface = SURFACES[0]!;
    const list = ADMIN_COPY.content.collection;
    const tableTop = (page: Page) =>
      page.getByRole('table').evaluate((table) => table.getBoundingClientRect().top + scrollY);
    const headerTop = (page: Page) =>
      page
        .getByRole('columnheader')
        .last()
        .evaluate((cell) => cell.getBoundingClientRect().top);

    test('the header stays below the top bar while the page scrolls; a wide table scrolls in its card', async ({
      page,
    }) => {
      await surface.open(page, { total: LONG_TOTAL, requests: [] });
      await controls(page, surface.navLabel).rowsPerPage.selectOption(String(FIFTY));
      await expect(surface.rows(page)).toHaveCount(FIFTY);
      await surface.rows(page).nth(TWENTY).scrollIntoViewIfNeeded();
      await surface.rows(page).last().scrollIntoViewIfNeeded();
      const barBottom = await page
        .getByRole('banner')
        .evaluate((bar) => bar.getBoundingClientRect().bottom);
      await expect.poll(() => headerTop(page)).toBeCloseTo(barBottom, 0);

      await page.setViewportSize({ width: PHONE_WIDTH, height: PHONE_HEIGHT });
      const widths = () =>
        page.getByRole('table').evaluate((table) => ({
          page: document.documentElement.scrollWidth - window.innerWidth,
          frame: getComputedStyle(table.parentElement!).overflowX,
          isWide: table.scrollWidth > table.parentElement!.clientWidth,
        }));
      expect((await widths()).page).toBeLessThanOrEqual(0);
      // The frame measures the table again after the resize, so it turns scrollable a moment later.
      await expect
        .poll(async () => {
          const { isWide, frame } = await widths();
          return !isWide || frame === 'auto';
        })
        .toBe(true);
    });

    test('selecting rows swaps the toolbar for the bulk bar and never moves the table', async ({
      page,
    }) => {
      await surface.open(page, { total: LONG_TOTAL, requests: [] });
      await expect(surface.rows(page).first()).toBeVisible();
      const addFilter = page.getByRole('button', { name: list.filters.add });
      const bar = page.getByRole('region', { name: ADMIN_COPY.content.bulk.region });
      for (const width of [1280, PHONE_WIDTH]) {
        await page.setViewportSize({ width, height: PHONE_HEIGHT });
        await expect(addFilter).toBeVisible();
        const before = await tableTop(page);
        const box = surface.rows(page).first().getByRole('checkbox');
        await box.click();
        await expect(bar).toBeVisible();
        await expect(addFilter).toBeHidden();
        expect(await tableTop(page)).toBe(before);
        await box.click();
        await expect(bar).toHaveCount(0);
        await expect(addFilter).toBeVisible();
        expect(await tableTop(page)).toBe(before);
      }
    });
  },
);

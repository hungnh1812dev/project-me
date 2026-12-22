import { expect, test, type Route } from '@playwright/test';

import { ADMIN_COPY, contentListPath } from '../src/Apps.contract';
import { HTTP } from '../src/E2e.constants';
import { endReview, enterAsReviewer } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

/** ADM-16 "Rows per page": a reviewer's collection list offers 10, 20 and 50 only; an owner's offers 100 too. */

const text = ADMIN_COPY.common.pagination;
const LIST_SLUG = 'reviewercap';
const TOTAL = 120;
const FIFTY = 50;
const REVIEWER_SIZES = ['10', '20', '50'];

const cors = (route: Route): Record<string, string> => ({
  'access-control-allow-origin': route.request().headers()['origin'] ?? '*',
  'access-control-allow-credentials': 'true',
  'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers':
    route.request().headers()['access-control-request-headers'] ?? '*',
});

// One test: a reviewer session starts only once per address in a few minutes.
test.describe('reviewer list cap', { tag: ['@cms-admin', '@cms-api', '@content-editing'] }, () => {
  test('the collection list offers a reviewer 10, 20 and 50 rows per page, never 100', async ({
    page,
    request,
  }) => {
    const requested: URL[] = [];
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
              fields: [
                {
                  path: 'title',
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
          }),
    );
    await page.route(
      new RegExp(`/api/v1/documents/collection/${LIST_SLUG}(\\?.*)?$`),
      async (route) => {
        const headers = cors(route);
        if (route.request().method() === 'OPTIONS')
          return route.fulfill({ status: HTTP.NO_CONTENT, headers });
        const url = new URL(route.request().url());
        requested.push(url);
        const pageSize = Number(url.searchParams.get('pageSize') ?? '20');
        const pageNumber = Number(url.searchParams.get('page') ?? '1');
        const first = (pageNumber - 1) * pageSize;
        const count = Math.max(0, Math.min(pageSize, TOTAL - first));
        return route.fulfill({
          status: HTTP.OK,
          contentType: 'application/json',
          headers,
          body: JSON.stringify({
            data: Array.from({ length: count }, (_, offset) => ({
              documentId: `doc-${first + offset}`,
              values: { title: `Row ${first + offset + 1}` },
              version: 1,
              updatedAt: new Date(Date.UTC(2026, 0, 1)).toISOString(),
            })),
            meta: { page: pageNumber, pageSize, total: TOTAL },
          }),
        });
      },
    );

    await enterAsReviewer(page, request);
    try {
      await page.goto(contentListPath(LIST_SLUG));
      const nav = page.getByRole('navigation', {
        name: ADMIN_COPY.content.collection.pagination.label,
      });
      await expect(nav).toBeVisible();
      const rowsPerPage = nav.getByLabel(text.rowsPerPage);
      expect(await rowsPerPage.locator('option').allInnerTexts()).toEqual(REVIEWER_SIZES);

      await rowsPerPage.selectOption(String(FIFTY));
      await expect(nav).toContainText(text.range(1, FIFTY, TOTAL));
      expect(requested.at(-1)?.searchParams.get('pageSize')).toBe(String(FIFTY));
      for (const url of requested) {
        expect(Number(url.searchParams.get('pageSize') ?? '20')).toBeLessThanOrEqual(FIFTY);
      }
    } finally {
      await endReview(page);
    }
  });
});

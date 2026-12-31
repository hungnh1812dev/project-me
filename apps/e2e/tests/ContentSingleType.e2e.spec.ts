import { expect, test, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY, contentListPath } from '../src/Apps.contract';
import { contentTypeName, skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { editUrlPattern, HTTP, PAGE_CV_B_NAME, PAGE_CV_B_SLUG } from '../src/E2e.constants';
import { contentSaveButton, fieldByLabel } from '../src/Locators.fixture';
import { emptySingleType, type RestoreDocument } from '../src/PublishedDocument.fixture';
import { bearer, ownerApiToken, signInAsOwner } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PAGE_CV_B_SLUG, 'page-not-found', 'page-status');

const copy = ADMIN_COPY.content;
const list = copy.collection;

// The dev data has no single type, so the catalog entry is faked: page-cv-b's
// definition with kind "single" served under its own slug.
const SINGLE_SLUG = 'e2e-single';
const DOCUMENT_ID = '11111111-1111-4111-8111-111111111111';
const SINGLE_NAME = 'Faked single document';
const LOADING_DELAY_MS = 1_500;
const CONTENT_TYPES_PATH = '/content-types';
// The query client retries a failed request with backoff before showing the error.
const RETRY_BACKOFF_MS = 20_000;

const documentsUrl = new RegExp(`${API_PATHS.singleDocument(SINGLE_SLUG)}(\\?|$)`);

async function fakeSingleType(page: Page, pageCvB: Record<string, unknown>): Promise<void> {
  await page.route(new RegExp(`${CONTENT_TYPES_PATH}/${SINGLE_SLUG}$`), (route) =>
    route.fulfill({
      json: { ...pageCvB, slug: SINGLE_SLUG, kind: 'single' },
    }),
  );
}

test.describe(
  'single type direct URL',
  { tag: ['@cms-admin', '@cms-api', '@content-editing'] },
  () => {
    let pageCvB: Record<string, unknown>;

    test.beforeEach(async ({ page, request }) => {
      const token = await ownerApiToken(request);
      const response = await request.get(apiUrl(`${CONTENT_TYPES_PATH}/${PAGE_CV_B_SLUG}`), {
        headers: bearer(token),
      });
      expect(response.status()).toBe(HTTP.OK);
      pageCvB = (await response.json()) as Record<string, unknown>;
      await signInAsOwner(page);
      await fakeSingleType(page, pageCvB);
    });

    test('without a document it shows the create form at the type address', async ({ page }) => {
      await page.route(documentsUrl, (route) => route.fulfill({ json: { data: null } }));
      await page.goto(`/content/${SINGLE_SLUG}`);
      await expect(contentSaveButton(page)).toBeVisible();
      await expect(fieldByLabel(page, 'Name').first()).toHaveValue('');
      await expect(page).toHaveURL(new RegExp(`/content/${SINGLE_SLUG}$`));
    });

    test('with a document it shows that document at the type address', async ({ page }) => {
      await page.route(documentsUrl, (route) =>
        route.fulfill({
          json: {
            data: {
              documentId: DOCUMENT_ID,
              version: 1,
              values: { name: SINGLE_NAME },
              components: {},
              _maskedFields: [],
            },
          },
        }),
      );
      await page.goto(`/content/${SINGLE_SLUG}`);
      await expect(fieldByLabel(page, 'Name').first()).toHaveValue(SINGLE_NAME);
      await expect(page).toHaveURL(new RegExp(`/content/${SINGLE_SLUG}$`));
    });

    test('a request failure shows the error with a retry', async ({ page }) => {
      await page.route(documentsUrl, (route) =>
        route.fulfill({ status: HTTP.SERVER_ERROR, json: {} }),
      );
      await page.goto(`/content/${SINGLE_SLUG}`);
      await expect(page.getByText(copy.loadFailed)).toBeVisible({
        timeout: RETRY_BACKOFF_MS,
      });
      await expect(page.getByRole('button', { name: ADMIN_COPY.common.retry })).toBeVisible();
    });

    test('a forbidden role sees the notice', async ({ page }) => {
      await page.route(documentsUrl, (route) =>
        route.fulfill({ status: HTTP.FORBIDDEN, json: {} }),
      );
      await page.goto(`/content/${SINGLE_SLUG}`);
      await expect(page.getByText(list.forbidden)).toBeVisible();
    });

    test('shows the loading skeleton while the request is pending', async ({ page }) => {
      await page.route(documentsUrl, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, LOADING_DELAY_MS));
        await route.fulfill({ status: HTTP.FORBIDDEN, json: {} });
      });
      await page.goto(`/content/${SINGLE_SLUG}`);
      await expect(page.getByText(copy.loading)).toBeAttached();
      await expect(page.locator('[aria-busy="true"]')).toBeVisible();
    });
  },
);

test(
  'a collection list is not redirected',
  { tag: ['@cms-admin', '@cms-api', '@content-editing'] },
  async ({ page }) => {
    await signInAsOwner(page);
    await page.goto(contentListPath(PAGE_CV_B_SLUG));
    await expect(page).toHaveURL(new RegExp(`/content/${PAGE_CV_B_SLUG}$`));
    await expect(page.getByRole('link', { name: list.newDocument }).first()).toBeVisible();
  },
);

// Real single type of the dev data (no document seeded): Page Not Found, a "Title" text field.
const REAL_SINGLE_SLUG = 'page-not-found';
const REAL_SINGLE_NAME = contentTypeName(REAL_SINGLE_SLUG);
const SECOND_SINGLE_SLUG = 'page-status';
const SECOND_SINGLE_NAME = contentTypeName(SECOND_SINGLE_SLUG);
const MENU_LABEL = ADMIN_COPY.access.nav.label;

test.describe(
  'single type reopened after work on another type (real types, in-app moves only)',
  { tag: ['@cms-admin', '@cms-api', '@content-editing'] },
  () => {
    const SAVED_TITLE = 'qc single saved title';
    let token = '';
    let otherDocumentId = '';
    let restores: RestoreDocument[] = [];

    const menuLink = (page: Page, name: string) =>
      page.getByRole('navigation', { name: MENU_LABEL }).getByRole('link', { name });

    const savedSingleOf = async (
      request: import('@playwright/test').APIRequestContext,
      slug = REAL_SINGLE_SLUG,
    ) => {
      const response = await request.get(`${apiUrl(API_PATHS.singleDocument(slug))}?status=draft`, {
        headers: bearer(token),
      });
      expect(response.status()).toBe(HTTP.OK);
      return ((await response.json()) as { data: { documentId: string } | null }).data;
    };

    test.beforeEach(async ({ request }) => {
      token = await ownerApiToken(request);
      restores = [
        await emptySingleType(request, token, REAL_SINGLE_SLUG),
        await emptySingleType(request, token, SECOND_SINGLE_SLUG),
      ];
      const created = await request.post(apiUrl(API_PATHS.collectionDocuments(PAGE_CV_B_SLUG)), {
        headers: bearer(token),
        data: { values: { name: 'qc single-type neighbour', position: 'qc' } },
      });
      expect(created.status()).toBe(HTTP.CREATED);
      otherDocumentId = ((await created.json()) as { documentId: string }).documentId;
    });

    test.afterEach(async ({ request }) => {
      await request.delete(apiUrl(API_PATHS.collectionDocument(PAGE_CV_B_SLUG, otherDocumentId)), {
        headers: bearer(token),
      });
      for (const restore of restores.reverse()) await restore(request);
    });

    test('case a: reopening from the side menu shows the saved document, not a new form', async ({
      page,
      request,
    }) => {
      await signInAsOwner(page);
      await menuLink(page, REAL_SINGLE_NAME).click();
      await expect(page).toHaveURL(new RegExp(`${contentListPath(REAL_SINGLE_SLUG)}$`));
      await fieldByLabel(page, 'Title').fill(SAVED_TITLE);
      await contentSaveButton(page).click();
      await expect(page.getByText(copy.saved).first()).toBeVisible();
      await expect(fieldByLabel(page, 'Title')).toHaveValue(SAVED_TITLE);
      const savedUrl = page.url();

      await menuLink(page, PAGE_CV_B_NAME).click();
      await expect(page).toHaveURL(new RegExp(`${contentListPath(PAGE_CV_B_SLUG)}$`));
      await page
        .getByRole('link', { name: /qc single-type neighbour/ })
        .first()
        .click();
      await expect(page).toHaveURL(editUrlPattern(PAGE_CV_B_SLUG));

      await menuLink(page, REAL_SINGLE_NAME).click();
      await expect(page).toHaveURL(savedUrl);
      await expect(fieldByLabel(page, 'Title')).toHaveValue(SAVED_TITLE);
      expect(await savedSingleOf(request)).not.toBeNull();
    });

    test("case a2: a create form never keeps another type's typed value", async ({ page }) => {
      await signInAsOwner(page);
      await menuLink(page, SECOND_SINGLE_NAME).click();
      await expect(page).toHaveURL(new RegExp(`${contentListPath('page-status')}$`));
      await menuLink(page, REAL_SINGLE_NAME).click();
      await expect(page).toHaveURL(new RegExp(`${contentListPath(REAL_SINGLE_SLUG)}$`));
      await page.locator('input[name="title"]').fill('typed in the first form');
      await menuLink(page, SECOND_SINGLE_NAME).click();
      await expect(page).toHaveURL(new RegExp(`${contentListPath('page-status')}$`));
      await expect(page.locator('input[name="title"]')).toHaveValue('');
      await expect(page.locator('input[name="title"]')).not.toHaveValue('typed in the first form');
    });
  },
);

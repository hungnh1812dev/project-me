import { randomUUID } from 'node:crypto';

import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import { API_PATHS, apiUrl, BFF_PATHS } from '../src/Api.endpoints';
import { CV_B_LIVE_LINK, cvBPayload } from '../src/CvPrint.fixture';
import {
  BFF_ERROR_CODES,
  CV_NO_INDEX_HEADER,
  CV_NOT_FOUND_HEADING,
  HTTP,
  MALFORMED_DOCUMENT_ID,
  PAGE_CV_B_SLUG,
  UNKNOWN_DOCUMENT_ID,
} from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { publishCollectionDocument, type RestoreDocument } from '../src/PublishedDocument.fixture';
import {
  bearer,
  openWebAsOwner,
  signInOnWebAsReader,
  withHumanCheck,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const REDIRECT_PERMANENT = 308;

/**
 * apps/web `/cv/b/<documentId>` private link (cv-private-link CPL-A) as the signed-in owner (PS-10):
 * the id variants and the BFF `GET /api/v1/cv/b/<documentId>` answers; and the removed CV-A link
 * `/cv/<documentId>` (PS-19), which answers the same 404 as an unknown CV-B id to every visitor. The
 * spec publishes one CV-B, keeps a second one as a draft, and removes both afterwards. What a
 * signed-out visitor or a reader gets on `/cv/b/<documentId>` is in `CvB`; another account in
 * `CvOwnerOnly`.
 */
test.describe('cv private link', { tag: ['@web', '@cms-api', '@public-site'] }, () => {
  test.describe.configure({ mode: 'serial', retries: 0 });

  const CV_NAME = `E2E Link CV ${Date.now()}`;
  const DRAFT_NAME = `E2E Link Draft ${Date.now()}`;
  const CV_POSITION = 'E2E Link Position';
  const SECRET_COMPANY = `E2E Link Co ${Date.now()}`;
  const REMOVED_CV_ID = randomUUID();

  let ownerToken = '';
  let publishedId = '';
  let draftId = '';
  let restorePublished: RestoreDocument | undefined;

  const webUrl = (path: string): string => `${e2eEnv.webUrl}${path}`;
  const cvBPath = (id: string): string => `/cv/b/${id}`;
  const bffPath = (id: string): string => `${BFF_PATHS.CV}/b/${id}`;
  const notFoundHeading = (page: Page) =>
    page.getByRole('heading', { level: 1, name: CV_NOT_FOUND_HEADING });

  test.beforeAll(async ({ request }: { request: APIRequestContext }) => {
    const login = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
      data: withHumanCheck({ email: e2eEnv.ownerEmail, password: e2eEnv.ownerPassword }),
    });
    ownerToken = ((await login.json()) as { accessToken: string }).accessToken;
    const published = await publishCollectionDocument(
      request,
      ownerToken,
      PAGE_CV_B_SLUG,
      cvBPayload(CV_NAME, CV_POSITION, SECRET_COMPANY),
    );
    publishedId = published.documentId;
    restorePublished = published.restore;
    const draft = await request.post(apiUrl(API_PATHS.collectionDocuments(PAGE_CV_B_SLUG)), {
      headers: bearer(ownerToken),
      data: cvBPayload(DRAFT_NAME, CV_POSITION, SECRET_COMPANY),
    });
    expect(draft.status()).toBe(HTTP.CREATED);
    draftId = ((await draft.json()) as { documentId: string }).documentId;
  });

  test.afterAll(async ({ request }: { request: APIRequestContext }) => {
    await restorePublished?.(request);
    const removed = await request.delete(
      apiUrl(API_PATHS.collectionDocument(PAGE_CV_B_SLUG, draftId)),
      { headers: bearer(ownerToken) },
    );
    expect(removed.status()).toBe(HTTP.NO_CONTENT);
  });

  test.describe('as the owner', () => {
    test.beforeEach(async ({ page }) => {
      await openWebAsOwner(page);
    });

    test('the CV renders with its title and safe outbound links', async ({ page }) => {
      await page.goto(webUrl(cvBPath(publishedId)));
      await expect(page).toHaveTitle(`${CV_NAME} - ${CV_POSITION}`);
      await expect(page.getByRole('link', { name: CV_B_LIVE_LINK })).toBeVisible();
      const rels = await page
        .locator('main a[href^="http"]')
        .evaluateAll((links) => links.map((link) => link.getAttribute('rel') ?? ''));
      for (const rel of rels) {
        expect(rel).toContain('noopener');
        expect(rel).toContain('noreferrer');
      }
    });

    test('an unknown id and a draft give the not-found message with the no-index header', async ({
      page,
    }) => {
      const api = page.context().request;
      for (const id of [UNKNOWN_DOCUMENT_ID, draftId]) {
        const response = await api.get(webUrl(cvBPath(id)));
        expect(response.status(), id).toBe(HTTP.OK);
        expect(response.headers()['x-robots-tag']).toBe(CV_NO_INDEX_HEADER);
        await page.goto(webUrl(cvBPath(id)));
        await expect(notFoundHeading(page)).toBeVisible();
        await expect(page.getByText(DRAFT_NAME)).toHaveCount(0);
      }
    });

    test('the id variants follow the plain id and carry the no-index header', async ({ page }) => {
      const api = page.context().request;
      const upper = await api.get(webUrl(cvBPath(publishedId.toUpperCase())));
      expect(upper.status()).toBe(HTTP.OK);
      expect(upper.headers()['x-robots-tag']).toBe(CV_NO_INDEX_HEADER);

      const slash = await api.get(webUrl(`${cvBPath(publishedId)}/`), { maxRedirects: 0 });
      expect(slash.status()).toBe(REDIRECT_PERMANENT);
      expect(slash.headers()['location']).toBe(cvBPath(publishedId));

      const extra = await api.get(webUrl(`${cvBPath(publishedId)}/x`));
      expect(extra.status()).toBe(HTTP.NOT_FOUND);
      expect(extra.headers()['x-robots-tag']).toBe(CV_NO_INDEX_HEADER);
    });

    test('the owner page HTML holds no other CV id', async ({ page }) => {
      const html = await (await page.context().request.get(webUrl(cvBPath(publishedId)))).text();
      expect(html).not.toContain(draftId);
    });

    test('the BFF answers the owner 200 for the CV and one 404 body for every bad id', async ({
      page,
    }) => {
      const api = page.context().request;
      const bodies: string[] = [];
      for (const id of [MALFORMED_DOCUMENT_ID, UNKNOWN_DOCUMENT_ID, draftId]) {
        const response = await api.get(webUrl(bffPath(id)));
        expect(response.status(), id).toBe(HTTP.NOT_FOUND);
        const text = await response.text();
        expect(text).toContain(BFF_ERROR_CODES.NOT_FOUND);
        expect(text).not.toContain(id);
        bodies.push(text);
      }
      expect(new Set(bodies).size).toBe(1);
      expect((await api.get(webUrl(bffPath(publishedId)))).status()).toBe(HTTP.OK);
      expect((await api.get(webUrl(`${BFF_PATHS.CV}/b`))).status()).toBe(HTTP.NOT_FOUND);
    });
  });

  test.describe('the removed CV-A link /cv/<documentId>', () => {
    // The owner reads an unknown CV-B id as the in-page not-found message (200); the removed link is
    // a 404 page for everyone, so the owner's status is not compared.
    const expectSameNotFoundAsUnknownCvB = async (
      page: Page,
      options: { isStatusCompared: boolean },
    ): Promise<void> => {
      const api = page.context().request;
      const removed = await api.get(webUrl(`/cv/${REMOVED_CV_ID}`));
      const unknown = await api.get(webUrl(cvBPath(randomUUID())));
      expect(removed.status()).toBe(HTTP.NOT_FOUND);
      if (options.isStatusCompared) {
        expect(removed.status()).toBe(unknown.status());
        expect(removed.headers()['cache-control']).toBe(unknown.headers()['cache-control']);
      }
      expect(removed.headers()['x-robots-tag']).toBe(unknown.headers()['x-robots-tag']);
      expect(removed.headers()['x-robots-tag']).toBe(CV_NO_INDEX_HEADER);
      await page.goto(webUrl(`/cv/${REMOVED_CV_ID}`));
      await expect(notFoundHeading(page)).toBeVisible();
    };

    test('signed out, it is the same 404 page as an unknown CV-B id', async ({ page }) => {
      await expectSameNotFoundAsUnknownCvB(page, { isStatusCompared: true });
    });

    test('as a reader, it is the same 404 page as an unknown CV-B id', async ({ page }) => {
      await page.goto(webUrl(`/cv/${REMOVED_CV_ID}`));
      await signInOnWebAsReader(page);
      await expectSameNotFoundAsUnknownCvB(page, { isStatusCompared: true });
    });

    test('as the owner, it is the same 404 page as an unknown CV-B id', async ({ page }) => {
      await openWebAsOwner(page);
      await expectSameNotFoundAsUnknownCvB(page, { isStatusCompared: false });
    });

    test('a deeper unknown path under /cv is a 404 page with the robots header and meta tag (PS-5)', async ({
      page,
    }) => {
      for (const path of ['/cv/x/y', '/cv/b/x/y']) {
        const response = await page.goto(webUrl(path));
        expect(response?.status(), path).toBe(HTTP.NOT_FOUND);
        expect(response?.headers()['x-robots-tag'], path).toBe(CV_NO_INDEX_HEADER);
        await expect(
          page.locator(`meta[name="robots"][content="${CV_NO_INDEX_HEADER}"]`),
          path,
        ).toHaveCount(1);
        await expect(notFoundHeading(page)).toBeVisible();
      }
    });

    test('the BFF has no CV-A route: 404 with the no-index header and no CV field', async ({
      request,
    }) => {
      const response = await request.get(webUrl(`${BFF_PATHS.CV}/${REMOVED_CV_ID}`));
      expect(response.status()).toBe(HTTP.NOT_FOUND);
      expect(response.headers()['x-robots-tag']).toBe(CV_NO_INDEX_HEADER);
      const text = await response.text();
      for (const field of ['"name"', '"position"', '"summary"', CV_NAME]) {
        expect(text).not.toContain(field);
      }
    });
  });
});

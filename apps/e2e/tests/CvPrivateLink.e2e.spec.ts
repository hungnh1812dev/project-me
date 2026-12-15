import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';

import { API_PATHS, apiUrl, BFF_PATHS } from '../src/Api.endpoints';
import {
  BFF_ERROR_CODES,
  CV_NO_INDEX_HEADER,
  CV_NOT_FOUND_HEADING,
  HTTP,
  MALFORMED_DOCUMENT_ID,
  PAGE_CV_A_SLUG,
  UNKNOWN_DOCUMENT_ID,
} from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { openWebAsOwner, withHumanCheck } from '../src/Session.fixture';

const REDIRECT_PERMANENT = 308;

/**
 * apps/web `/cv/<documentId>` private link (cv-private-link CPL-A) as the signed-in owner (PS-10):
 * the page states, the id variants and the BFF `GET /api/v1/cv/<documentId>` answers. The spec
 * publishes one CV, keeps a second one as a draft, and removes both afterwards. What a signed-out
 * visitor, a reader or another account gets is in `CvOwnerOnly`.
 */
test.describe(
  'cv private link',
  { tag: ['@web', '@cms-api', '@public-site', '@group-published-cv'] },
  () => {
    test.describe.configure({ mode: 'serial', retries: 0 });

    const CV_NAME = `E2E Link CV ${Date.now()}`;
    const DRAFT_NAME = `E2E Link Draft ${Date.now()}`;
    const CV_POSITION = 'E2E Link Position';

    let ownerToken = '';
    let publishedId = '';
    let draftId = '';

    const webUrl = (path: string): string => `${e2eEnv.webUrl}${path}`;
    const ownerHeaders = () => ({ authorization: `Bearer ${ownerToken}` });

    const createCv = async (
      request: APIRequestContext,
      name: string,
    ): Promise<{ documentId: string; version: number }> => {
      const created: APIResponse = await request.post(apiUrl(API_PATHS.documents(PAGE_CV_A_SLUG)), {
        headers: ownerHeaders(),
        data: { values: { name, position: CV_POSITION, isMain: false, summary: '<p>Link CV</p>' } },
      });
      return (await created.json()) as { documentId: string; version: number };
    };

    test.beforeAll(async ({ request }) => {
      const login = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
        data: withHumanCheck({ email: e2eEnv.ownerEmail, password: e2eEnv.ownerPassword }),
      });
      ownerToken = ((await login.json()) as { accessToken: string }).accessToken;
      const published = await createCv(request, CV_NAME);
      publishedId = published.documentId;
      await request.post(apiUrl(`${API_PATHS.document(PAGE_CV_A_SLUG, publishedId)}/publish`), {
        headers: ownerHeaders(),
        data: { expectedVersion: published.version },
      });
      draftId = (await createCv(request, DRAFT_NAME)).documentId;
    });

    test.beforeEach(async ({ page }) => {
      await openWebAsOwner(page);
    });

    test.afterAll(async ({ request }) => {
      for (const documentId of [publishedId, draftId]) {
        const removed = await request.delete(
          apiUrl(API_PATHS.document(PAGE_CV_A_SLUG, documentId)),
          {
            headers: ownerHeaders(),
          },
        );
        expect(removed.status()).toBe(HTTP.NO_CONTENT);
      }
    });

    test('the CV renders with its title and safe outbound links', async ({ page }) => {
      await page.goto(webUrl(`/cv/${publishedId}`));
      await expect(page.getByRole('heading', { level: 1, name: CV_NAME })).toBeVisible();
      await expect(page).toHaveTitle(`${CV_NAME} - ${CV_POSITION}`);
      const rels = await page
        .locator('main a[href^="http"]')
        .evaluateAll((links) => links.map((link) => link.getAttribute('rel') ?? ''));
      for (const rel of rels) {
        expect(rel).toContain('noopener');
        expect(rel).toContain('noreferrer');
      }
    });

    test('/cv and a malformed id give the 404 page; an unknown id and a draft give the not-found message', async ({
      page,
    }) => {
      const api = page.context().request;
      for (const path of ['/cv', `/cv/${MALFORMED_DOCUMENT_ID}`]) {
        const response = await api.get(webUrl(path));
        expect({ status: response.status(), robots: response.headers()['x-robots-tag'] }).toEqual({
          status: HTTP.NOT_FOUND,
          robots: CV_NO_INDEX_HEADER,
        });
        await page.goto(webUrl(path));
        await expect(
          page.getByRole('heading', { level: 1, name: CV_NOT_FOUND_HEADING }),
        ).toBeVisible();
      }
      for (const id of [UNKNOWN_DOCUMENT_ID, draftId]) {
        const response = await api.get(webUrl(`/cv/${id}`));
        expect(response.status(), id).toBe(HTTP.OK);
        expect(response.headers()['x-robots-tag']).toBe(CV_NO_INDEX_HEADER);
        await page.goto(webUrl(`/cv/${id}`));
        await expect(
          page.getByRole('heading', { level: 1, name: CV_NOT_FOUND_HEADING }),
        ).toBeVisible();
        await expect(page.getByRole('heading', { level: 1, name: DRAFT_NAME })).toHaveCount(0);
      }
    });

    test('the id variants follow the plain id and carry the no-index header', async ({ page }) => {
      const api = page.context().request;
      const upper = await api.get(webUrl(`/cv/${publishedId.toUpperCase()}`));
      expect(upper.status()).toBe(HTTP.OK);
      expect(upper.headers()['x-robots-tag']).toBe(CV_NO_INDEX_HEADER);

      const slash = await api.get(webUrl(`/cv/${publishedId}/`), { maxRedirects: 0 });
      expect(slash.status()).toBe(REDIRECT_PERMANENT);
      expect(slash.headers()['location']).toBe(`/cv/${publishedId}`);

      const extra = await api.get(webUrl(`/cv/${publishedId}/x`));
      expect(extra.status()).toBe(HTTP.NOT_FOUND);
      expect(extra.headers()['x-robots-tag']).toBe(CV_NO_INDEX_HEADER);
    });

    test('the owner page HTML holds no other CV id', async ({ page }) => {
      const html = await (await page.context().request.get(webUrl(`/cv/${publishedId}`))).text();
      expect(html).not.toContain(draftId);
    });

    test('the BFF answers the owner 200 for the CV and one 404 body for every bad id', async ({
      page,
    }) => {
      const api = page.context().request;
      const bodies: string[] = [];
      for (const id of [MALFORMED_DOCUMENT_ID, UNKNOWN_DOCUMENT_ID, draftId]) {
        const response = await api.get(webUrl(`${BFF_PATHS.CV}/${id}`));
        expect(response.status(), id).toBe(HTTP.NOT_FOUND);
        const text = await response.text();
        expect(text).toContain(BFF_ERROR_CODES.NOT_FOUND);
        expect(text).not.toContain(id);
        bodies.push(text);
      }
      expect(new Set(bodies).size).toBe(1);
      expect((await api.get(webUrl(`${BFF_PATHS.CV}/${publishedId}`))).status()).toBe(HTTP.OK);
      expect((await api.get(webUrl(BFF_PATHS.CV))).status()).toBe(HTTP.NOT_FOUND);
    });
  },
);

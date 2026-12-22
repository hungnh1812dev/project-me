import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { contentListPath } from '../src/Apps.contract';
import { HTTP, PAGE_CV_A_SLUG, RUN_ID } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { bearer, ownerApiToken, signInAsOwner, withHumanCheck } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const LIST_REFUSED_CODE = 'DOCUMENT_LIST_NOT_ALLOWED';
const FORBIDDEN_CODE = 'FORBIDDEN';
const LIST_QUERIES = ['', '?page=1', '?pageSize=5', '?sort=name', '?filter[position]=x'];
const CV_LIST_QUERY = '{ pageCvAList { meta { total } } }';
const CV_ALIAS_QUERY = '{ cvs: pageCvAList { meta { total } } }';
const CV_FRAGMENT_QUERY = 'fragment F on Query { pageCvAList { meta { total } } } { ...F }';
const TYPO_QUERY = '{ pageCvAListt { meta { total } } }';
const UNKNOWN_DOCUMENT_ID = 'e2e-unknown-document';
const CV_NAME = `E2E LinkOnly CV ${RUN_ID}`;

const READ_ROW = { subject: PAGE_CV_A_SLUG, action: 'read' };
const UPDATE_ROW = { subject: PAGE_CV_A_SLUG, action: 'update' };

interface GraphqlBody {
  data?: Record<string, unknown> | null;
  errors?: { message: string }[];
}

/**
 * Link-only list (CM-13, PS-10): `page-cv-a` is owner-only, so an actor with no read on it (anonymous,
 * the seeded reader) is refused with the generic `FORBIDDEN` before the link-only rule; an actor with
 * a named `read` and no write action gets `DOCUMENT_LIST_NOT_ALLOWED` and still reads by id.
 */
test.describe(
  'link-only list',
  { tag: ['@cms-api', '@cms-admin', '@public-site', '@content-editing'] },
  () => {
    test.describe.configure({ mode: 'serial', retries: 0 });

    let ownerToken = '';
    let readerToken = '';
    let readOnlyToken = '';
    let writeToken = '';
    const tokenIds: string[] = [];
    let documentId = '';

    const createToken = async (
      request: APIRequestContext,
      name: string,
      permissions: object[],
    ): Promise<string> => {
      const response = await request.post(apiUrl(API_PATHS.API_TOKENS), {
        headers: bearer(ownerToken),
        data: { name: `${name} ${RUN_ID}`, scope: { permissions } },
      });
      expect(response.status()).toBe(HTTP.CREATED);
      const created = (await response.json()) as { id: string; token: string };
      tokenIds.push(created.id);
      return created.token;
    };

    const graphql = async (
      request: APIRequestContext,
      token: string | null,
      query: string,
    ): Promise<{ status: number; body: GraphqlBody }> => {
      const response = await request.post(apiUrl(API_PATHS.GRAPHQL), {
        headers: token === null ? {} : bearer(token),
        data: { query },
      });
      return { status: response.status(), body: (await response.json()) as GraphqlBody };
    };

    const list = (
      request: APIRequestContext,
      token: string | null,
      query: string,
    ): Promise<APIResponse> =>
      request.get(`${apiUrl(API_PATHS.collectionDocuments(PAGE_CV_A_SLUG))}${query}`, {
        headers: token === null ? {} : bearer(token),
      });

    test.beforeAll(async ({ request }) => {
      ownerToken = await ownerApiToken(request);
      const login = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
        data: withHumanCheck({ email: e2eEnv.readerEmail, password: e2eEnv.readerPassword }),
      });
      expect(login.status()).toBe(HTTP.OK);
      readerToken = ((await login.json()) as { accessToken: string }).accessToken;
      readOnlyToken = await createToken(request, 'e2e-link-read', [READ_ROW]);
      writeToken = await createToken(request, 'e2e-link-write', [READ_ROW, UPDATE_ROW]);
      const created = await request.post(apiUrl(API_PATHS.collectionDocuments(PAGE_CV_A_SLUG)), {
        headers: bearer(ownerToken),
        data: { values: { name: CV_NAME, position: 'E2E', isMain: false, summary: '<p>x</p>' } },
      });
      expect(created.status()).toBe(HTTP.CREATED);
      documentId = ((await created.json()) as { documentId: string }).documentId;
      const published = await request.post(
        apiUrl(`${API_PATHS.collectionDocument(PAGE_CV_A_SLUG, documentId)}/publish`),
        { headers: bearer(ownerToken), data: { expectedVersion: 1 } },
      );
      expect(published.status()).toBe(HTTP.OK);
    });

    test.afterAll(async ({ request }) => {
      await request.delete(apiUrl(API_PATHS.collectionDocument(PAGE_CV_A_SLUG, documentId)), {
        headers: bearer(ownerToken),
      });
      for (const id of tokenIds) {
        await request.post(apiUrl(`${API_PATHS.API_TOKENS}/${id}/revoke`), {
          headers: bearer(ownerToken),
        });
      }
    });

    test('REST list is refused with the generic code to actors with no read, with one body', async ({
      request,
    }) => {
      for (const token of [null, readerToken]) {
        const bodies = new Set<string>();
        for (const query of LIST_QUERIES) {
          const response = await list(request, token, query);
          expect(response.status()).toBe(HTTP.FORBIDDEN);
          expect(response.headers()['x-total-count']).toBeUndefined();
          const text = await response.text();
          expect(text).toContain(FORBIDDEN_CODE);
          expect(text).not.toContain(LIST_REFUSED_CODE);
          expect(text).not.toContain(CV_NAME);
          bodies.add(text.replace(/"requestId":"[^"]*"/, ''));
        }
        expect(bodies.size).toBe(1);
      }
    });

    test('REST list is refused as link-only to a read-only token, with one body', async ({
      request,
    }) => {
      const bodies = new Set<string>();
      for (const query of LIST_QUERIES) {
        const response = await list(request, readOnlyToken, query);
        expect(response.status()).toBe(HTTP.FORBIDDEN);
        expect(response.headers()['x-total-count']).toBeUndefined();
        const text = await response.text();
        expect(text).toContain(LIST_REFUSED_CODE);
        expect(text).not.toContain(CV_NAME);
        bodies.add(text.replace(/"requestId":"[^"]*"/, ''));
      }
      expect(bodies.size).toBe(1);
    });

    test('REST list works for the owner and for a token with a write scope', async ({
      request,
    }) => {
      for (const token of [ownerToken, writeToken]) {
        const response = await list(request, token, '');
        expect(response.status()).toBe(HTTP.OK);
      }
    });

    test('read by id is refused to actors with no read, with one answer', async ({ request }) => {
      const answers = new Set<string>();
      for (const token of [null, readerToken]) {
        for (const id of [documentId, UNKNOWN_DOCUMENT_ID]) {
          const response = await request.get(
            apiUrl(API_PATHS.collectionDocument(PAGE_CV_A_SLUG, id)),
            {
              headers: token === null ? {} : bearer(token),
            },
          );
          expect(response.status()).toBe(HTTP.FORBIDDEN);
          const text = await response.text();
          expect(text).toContain(FORBIDDEN_CODE);
          expect(text).not.toContain(CV_NAME);
          answers.add(
            `${token === null ? 'anonymous' : 'reader'} ${text.replace(/"requestId":"[^"]*"/, '')}`,
          );
        }
      }
      expect(answers.size).toBe(2);
    });

    test('read by id is served to a read-only token', async ({ request }) => {
      const response = await request.get(
        apiUrl(API_PATHS.collectionDocument(PAGE_CV_A_SLUG, documentId)),
        {
          headers: bearer(readOnlyToken),
        },
      );
      expect(response.status()).toBe(HTTP.OK);
      expect(await response.text()).toContain(CV_NAME);
    });

    test('GraphQL gives actors with no read no pageCvA field, like a typo', async ({ request }) => {
      for (const token of [null, readerToken]) {
        const typo = await graphql(request, token, TYPO_QUERY);
        expect(typo.body.errors?.length).toBeGreaterThan(0);
        const queries = [
          CV_LIST_QUERY,
          CV_ALIAS_QUERY,
          CV_FRAGMENT_QUERY,
          `{ pageCvA(documentId: "${documentId}") { documentId } }`,
        ];
        for (const query of queries) {
          const hidden = await graphql(request, token, query);
          expect(hidden.status).toBe(typo.status);
          expect(hidden.body.data ?? null).toBeNull();
          expect(JSON.stringify(hidden.body)).not.toContain(CV_NAME);
          expect(hidden.body.errors?.length).toBeGreaterThan(0);
          for (const error of hidden.body.errors ?? []) {
            expect(error.message).toMatch(/Cannot query field/);
          }
        }
      }
    });

    test('GraphQL hides pageCvAList from a read-only token and keeps pageCvA(documentId:)', async ({
      request,
    }) => {
      const typo = await graphql(request, readOnlyToken, TYPO_QUERY);
      expect(typo.body.errors?.length).toBeGreaterThan(0);
      for (const query of [CV_LIST_QUERY, CV_ALIAS_QUERY, CV_FRAGMENT_QUERY]) {
        const hidden = await graphql(request, readOnlyToken, query);
        expect(hidden.status).toBe(typo.status);
        expect(hidden.body.data ?? null).toBeNull();
        expect(
          hidden.body.errors?.map((error) => error.message.replace(/pageCvAList/, '<f>')),
        ).toEqual(typo.body.errors?.map((error) => error.message.replace(/pageCvAListt/, '<f>')));
      }
      const byId = await graphql(
        request,
        readOnlyToken,
        `{ pageCvA(documentId: "${documentId}") { documentId } }`,
      );
      expect(byId.body.errors).toBeUndefined();
      expect(byId.body.data?.['pageCvA']).not.toBeNull();
    });

    test('GraphQL lists for the owner and for a token with a write scope', async ({ request }) => {
      for (const token of [ownerToken, writeToken]) {
        const listed = await graphql(request, token, CV_LIST_QUERY);
        expect(listed.body.errors).toBeUndefined();
        expect(listed.body.data?.['pageCvAList']).toBeTruthy();
      }
    });

    test('cms-admin CV list opens for the owner', async ({ page, request }) => {
      // The admin list shows drafts (status=draft); the document made in beforeAll is published,
      // so this test makes its own draft and removes it when done.
      const draftName = `E2E LinkOnly draft ${RUN_ID}`;
      const created = await request.post(apiUrl(API_PATHS.collectionDocuments(PAGE_CV_A_SLUG)), {
        headers: bearer(ownerToken),
        data: { values: { name: draftName, position: 'E2E', isMain: false, summary: '<p>x</p>' } },
      });
      expect(created.status()).toBe(HTTP.CREATED);
      const draftId = ((await created.json()) as { documentId: string }).documentId;
      try {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await signInAsOwner(page);
        await page.goto(contentListPath(PAGE_CV_A_SLUG));
        await expect(page.getByText(draftName)).toBeVisible();
        expect(errors).toEqual([]);
      } finally {
        await request.delete(apiUrl(API_PATHS.collectionDocument(PAGE_CV_A_SLUG, draftId)), {
          headers: bearer(ownerToken),
        });
      }
    });
  },
);

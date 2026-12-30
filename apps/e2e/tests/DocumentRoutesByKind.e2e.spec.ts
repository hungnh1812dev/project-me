import { expect, test, type APIResponse } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import {
  ADMIN_COPY,
  API_ERROR_CODES,
  contentEditPath,
  contentListPath,
} from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import {
  E2E_VISITOR_ROLE,
  HTTP,
  PAGE_CV_B_SLUG,
  REVIEWER_ERROR_CODES,
  UNKNOWN_DOCUMENT_ID,
} from '../src/E2e.constants';
import { contentSaveButton, fieldByLabel } from '../src/Locators.fixture';
import { emptySingleType, type RestoreDocument } from '../src/PublishedDocument.fixture';
import {
  bearer,
  ownerApiToken,
  setReviewerAccess,
  setReviewerRoleRows,
  signInAsOwner,
  withHumanCheck,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: true });
skipWithoutContentTypes(PAGE_CV_B_SLUG, 'page-not-found');

const copy = ADMIN_COPY.content;
// Real single type of the dev data (no document seeded): a "Title" text field.
const SINGLE_SLUG = 'page-not-found';
const UNKNOWN_SLUG = 'no-such-type-by-kind';
const DRAFT_TITLE = 'by-kind draft title';
const PUBLISHED_TITLE = 'by-kind published title';
const EDITED_TITLE = 'by-kind edited title';
const REVIEWER_NOTE = 'By-kind read';
const DOCUMENTS_SEGMENT = API_PATHS.DOCUMENTS;
const COLLECTION_SEGMENT = API_PATHS.collectionDocuments('').replace(/\/$/, '');
const READ_ALL_ROWS = [{ subject: '*', action: 'read' }];

const singleUrl = (suffix = '') => `${apiUrl(API_PATHS.singleDocument(SINGLE_SLUG))}${suffix}`;

interface SingleAnswer {
  data: { documentId: string; version: number; values: { title?: string } } | null;
}

async function readAnswer(response: APIResponse): Promise<SingleAnswer> {
  expect(response.status()).toBe(HTTP.OK);
  return (await response.json()) as SingleAnswer;
}

async function errorCodeOf(response: APIResponse): Promise<string | undefined> {
  return ((await response.json()) as { errorCode?: string }).errorCode;
}

test.describe(
  'document routes by type kind',
  { tag: ['@cms-api', '@cms-admin', '@content-editing'] },
  () => {
    let token = '';
    let restore: RestoreDocument;

    test.beforeEach(async ({ request }) => {
      token = await ownerApiToken(request);
      restore = await emptySingleType(request, token, SINGLE_SLUG);
    });

    test.afterEach(async ({ request }) => {
      await restore(request);
    });

    test('single read: null, draft for the editor, 400 on a page key', async ({ request }) => {
      const empty = await readAnswer(
        await request.get(singleUrl('?status=draft'), { headers: bearer(token) }),
      );
      expect(empty.data).toBeNull();

      const created = await request.post(singleUrl(), {
        headers: bearer(token),
        data: { values: { title: DRAFT_TITLE } },
      });
      expect(created.status()).toBe(HTTP.CREATED);

      const draft = await readAnswer(
        await request.get(singleUrl('?status=draft'), { headers: bearer(token) }),
      );
      expect(draft.data?.values.title).toBe(DRAFT_TITLE);
      const published = await readAnswer(
        await request.get(singleUrl('?status=published'), { headers: bearer(token) }),
      );
      expect(published.data).toBeNull();

      const paged = await request.get(singleUrl('?status=draft&page=1'), {
        headers: bearer(token),
      });
      expect(paged.status()).toBe(HTTP.BAD_REQUEST);
    });

    test('single writes: second create 409, save, publish, discard, no document 404', async ({
      request,
    }) => {
      const noDocument = await request.post(singleUrl('/publish'), {
        headers: bearer(token),
        data: { expectedVersion: 1 },
      });
      expect(noDocument.status()).toBe(HTTP.NOT_FOUND);

      const created = await request.post(singleUrl(), {
        headers: bearer(token),
        data: { values: { title: DRAFT_TITLE } },
      });
      expect(created.status()).toBe(HTTP.CREATED);
      const ref = (await created.json()) as { documentId: string; version: number };

      const second = await request.post(singleUrl(), {
        headers: bearer(token),
        data: { values: { title: DRAFT_TITLE } },
      });
      expect(second.status()).toBe(HTTP.CONFLICT);
      expect(await errorCodeOf(second)).toBe(API_ERROR_CODES.DOCUMENT_SINGLE_EXISTS);

      const saved = await request.put(singleUrl(), {
        headers: bearer(token),
        data: { values: { title: PUBLISHED_TITLE }, version: ref.version },
      });
      expect(saved.status()).toBe(HTTP.OK);
      const savedRef = (await saved.json()) as { version: number };

      const stale = await request.put(singleUrl(), {
        headers: bearer(token),
        data: { values: { title: EDITED_TITLE }, version: ref.version },
      });
      expect(stale.status()).toBe(HTTP.CONFLICT);
      expect(await errorCodeOf(stale)).toBe(API_ERROR_CODES.DOCUMENT_VERSION_CONFLICT);

      const published = await request.post(singleUrl('/publish'), {
        headers: bearer(token),
        data: { expectedVersion: savedRef.version },
      });
      expect(published.status()).toBe(HTTP.OK);
      const publishedRead = await readAnswer(
        await request.get(singleUrl('?status=published'), { headers: bearer(token) }),
      );
      expect(publishedRead.data?.values.title).toBe(PUBLISHED_TITLE);

      const edited = await request.put(singleUrl(), {
        headers: bearer(token),
        data: { values: { title: EDITED_TITLE }, version: savedRef.version },
      });
      expect(edited.status()).toBe(HTTP.OK);
      const editedRef = (await edited.json()) as { version: number };
      const discarded = await request.post(singleUrl('/discard'), {
        headers: bearer(token),
        data: { expectedVersion: editedRef.version },
      });
      expect(discarded.status()).toBe(HTTP.OK);
      const restored = await readAnswer(
        await request.get(singleUrl('?status=draft'), { headers: bearer(token) }),
      );
      expect(restored.data?.values.title).toBe(PUBLISHED_TITLE);
    });

    test('collection list default query, item read, wrong kind and unknown slug', async ({
      request,
    }) => {
      const list = await request.get(
        `${apiUrl(API_PATHS.collectionDocuments(PAGE_CV_B_SLUG))}?status=draft`,
        { headers: bearer(token) },
      );
      expect(list.status()).toBe(HTTP.OK);
      const body = (await list.json()) as { data: { documentId: string }[]; meta: unknown };
      expect(Array.isArray(body.data)).toBe(true);
      expect(body.meta).toBeDefined();
      if (body.data[0]) {
        const item = await request.get(
          `${apiUrl(API_PATHS.collectionDocument(PAGE_CV_B_SLUG, body.data[0].documentId))}?status=draft`,
          { headers: bearer(token) },
        );
        expect(item.status()).toBe(HTTP.OK);
      }

      const wrongKinds = [
        `${apiUrl(API_PATHS.collectionDocuments(SINGLE_SLUG))}?status=draft`,
        `${apiUrl(API_PATHS.collectionDocument(SINGLE_SLUG, UNKNOWN_DOCUMENT_ID))}?status=draft`,
        `${apiUrl(API_PATHS.singleDocument(PAGE_CV_B_SLUG))}?status=draft`,
        `${apiUrl(API_PATHS.singleDocument(UNKNOWN_SLUG))}?status=draft`,
        `${apiUrl(API_PATHS.collectionDocuments(UNKNOWN_SLUG))}?status=draft`,
      ];
      for (const url of wrongKinds) {
        const response = await request.get(url, { headers: bearer(token) });
        expect(response.status(), url).toBe(HTTP.NOT_FOUND);
      }
    });

    test('a reviewer reads the published document only and cannot write', async ({ request }) => {
      const ref = await request.post(singleUrl(), {
        headers: bearer(token),
        data: { values: { title: PUBLISHED_TITLE } },
      });
      expect(ref.status()).toBe(HTTP.CREATED);
      const version = ((await ref.json()) as { version: number }).version;
      const published = await request.post(singleUrl('/publish'), {
        headers: bearer(token),
        data: { expectedVersion: version },
      });
      expect(published.status()).toBe(HTTP.OK);

      await setReviewerRoleRows(request, READ_ALL_ROWS);
      await setReviewerAccess(request, true);
      try {
        const entry = await request.post(apiUrl(API_PATHS.REVIEWER.SESSIONS), {
          data: withHumanCheck({ visitorRole: E2E_VISITOR_ROLE, note: REVIEWER_NOTE }),
        });
        expect(entry.status()).toBe(HTTP.CREATED);
        const reviewerToken = ((await entry.json()) as { accessToken: string }).accessToken;

        const read = await readAnswer(
          await request.get(singleUrl('?status=published'), { headers: bearer(reviewerToken) }),
        );
        expect(read.data?.values.title).toBe(PUBLISHED_TITLE);

        const write = await request.put(singleUrl(), {
          headers: bearer(reviewerToken),
          data: { values: { title: EDITED_TITLE }, version: version + 1 },
        });
        expect(write.status()).toBe(HTTP.FORBIDDEN);
        expect(await errorCodeOf(write)).toBe(REVIEWER_ERROR_CODES.READ_ONLY);
      } finally {
        await setReviewerAccess(request, false);
        await setReviewerRoleRows(request, []);
      }
    });

    test('cms-admin: one documents request, save and publish use the single routes, old address redirects', async ({
      page,
    }) => {
      const documentRequests: string[] = [];
      page.on('request', (req) => {
        const { pathname } = new URL(req.url());
        const at = pathname.indexOf(DOCUMENTS_SEGMENT);
        if (at >= 0) documentRequests.push(`${req.method()} ${pathname.slice(at)}`);
      });

      await signInAsOwner(page);
      await page.goto(contentListPath(SINGLE_SLUG));
      await expect(contentSaveButton(page)).toBeVisible();
      expect(documentRequests).toEqual([`GET ${API_PATHS.singleDocument(SINGLE_SLUG)}`]);

      await fieldByLabel(page, 'Title').fill(DRAFT_TITLE);
      await contentSaveButton(page).click();
      await expect(page.getByText(copy.saved).first()).toBeVisible();
      expect(documentRequests).toContain(`POST ${API_PATHS.singleDocument(SINGLE_SLUG)}`);

      await page.getByRole('button', { name: copy.actions.publish, exact: true }).click();
      await expect(page.getByText(copy.actions.published).first()).toBeVisible();
      expect(documentRequests).toContain(`POST ${API_PATHS.singleDocumentPublish(SINGLE_SLUG)}`);
      expect(documentRequests.some((entry) => entry.includes(COLLECTION_SEGMENT))).toBe(false);

      await page.goto(contentEditPath(SINGLE_SLUG, UNKNOWN_DOCUMENT_ID));
      await expect(page).toHaveURL(new RegExp(`${contentListPath(SINGLE_SLUG)}$`));
    });
  },
);

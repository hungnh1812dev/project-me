import { expect, type APIRequestContext } from '@playwright/test';

import { API_PATHS, apiUrl } from './Api.endpoints';
import { HTTP } from './E2e.constants';
import { bearer } from './Session.fixture';

/** Puts the data a fixture changed back; run it in the spec's `afterAll`. */
export type RestoreDocument = (request: APIRequestContext) => Promise<void>;

interface WrittenRef {
  documentId: string;
  version: number;
}

interface SingleRecord {
  version: number;
  values: Record<string, unknown>;
  components: Record<string, unknown>;
}

/** Creates and publishes a document of a collection type; `restore` deletes it. */
export async function publishCollectionDocument(
  request: APIRequestContext,
  token: string,
  slug: string,
  data: object,
): Promise<{ documentId: string; restore: RestoreDocument }> {
  const created = await request.post(apiUrl(API_PATHS.collectionDocuments(slug)), {
    headers: bearer(token),
    data,
  });
  expect(created.status()).toBe(HTTP.CREATED);
  const draft = (await created.json()) as WrittenRef;
  const published = await request.post(
    apiUrl(API_PATHS.collectionDocumentPublish(slug, draft.documentId)),
    { headers: bearer(token), data: { expectedVersion: draft.version } },
  );
  expect(published.status()).toBe(HTTP.OK);
  const restore: RestoreDocument = async (apiRequest) => {
    const removed = await apiRequest.delete(
      apiUrl(API_PATHS.collectionDocument(slug, draft.documentId)),
      { headers: bearer(token) },
    );
    expect(removed.status()).toBe(HTTP.NO_CONTENT);
  };
  return { documentId: draft.documentId, restore };
}

async function readSingle(
  request: APIRequestContext,
  token: string,
  slug: string,
  status: 'draft' | 'published',
): Promise<SingleRecord | null> {
  const response = await request.get(`${apiUrl(API_PATHS.singleDocument(slug))}?status=${status}`, {
    headers: bearer(token),
  });
  expect(response.status()).toBe(HTTP.OK);
  return ((await response.json()) as { data: SingleRecord | null }).data;
}

async function removeSingle(
  request: APIRequestContext,
  token: string,
  slug: string,
): Promise<void> {
  const removed = await request.delete(apiUrl(API_PATHS.singleDocument(slug)), {
    headers: bearer(token),
  });
  expect(removed.status()).toBe(HTTP.NO_CONTENT);
}

async function createSingle(
  request: APIRequestContext,
  token: string,
  slug: string,
  data: object,
): Promise<WrittenRef> {
  const created = await request.post(apiUrl(API_PATHS.singleDocument(slug)), {
    headers: bearer(token),
    data,
  });
  expect(created.status()).toBe(HTTP.CREATED);
  return (await created.json()) as WrittenRef;
}

async function publishSingleDraft(
  request: APIRequestContext,
  token: string,
  slug: string,
  version: number,
): Promise<void> {
  const published = await request.post(apiUrl(API_PATHS.singleDocumentPublish(slug)), {
    headers: bearer(token),
    data: { expectedVersion: version },
  });
  expect(published.status()).toBe(HTTP.OK);
}

/**
 * Removes the one document of a single type, so a spec starts from a type with none (CE-15:
 * a second create is a 409). The returned function removes what the spec left and puts the
 * removed document back, published again when it was.
 */
export async function emptySingleType(
  request: APIRequestContext,
  token: string,
  slug: string,
): Promise<RestoreDocument> {
  const draft = await readSingle(request, token, slug, 'draft');
  const wasPublished = (await readSingle(request, token, slug, 'published')) !== null;
  if (draft) await removeSingle(request, token, slug);
  return async (apiRequest) => {
    if ((await readSingle(apiRequest, token, slug, 'draft')) !== null)
      await removeSingle(apiRequest, token, slug);
    if (!draft) return;
    const restored = await createSingle(apiRequest, token, slug, {
      values: draft.values,
      components: draft.components,
    });
    if (wasPublished) await publishSingleDraft(apiRequest, token, slug, restored.version);
  };
}

/** Publishes `data` as the one document of a single type; `restore` puts the type back as it was. */
export async function publishSingleDocument(
  request: APIRequestContext,
  token: string,
  slug: string,
  data: object,
): Promise<RestoreDocument> {
  const restore = await emptySingleType(request, token, slug);
  const created = await createSingle(request, token, slug, data);
  await publishSingleDraft(request, token, slug, created.version);
  return restore;
}

import { API_ENDPOINTS } from '@config/Api.endpoints';
import { createApiClient } from '@lib/Api.client';
import { createFakeApi, TEST_API_BASE_URL, type FakeHandler } from '@test/FakeApi.fixture';

import { CONTENT_LIST_PAGE_SIZE } from '../Content.constants';
import { createContentApi } from './Content.api';

const { SINGLE, COLLECTION } = API_ENDPOINTS.DOCUMENTS;
const SLUG = 'post';
const DOC_ID = 'doc_1';
const WRITTEN = { documentId: DOC_ID, version: 2 };
const RECORD = { documentId: DOC_ID, version: 1, values: {}, components: {}, _maskedFields: ['a'] };
const TREE = { values: { title: 'x' } };

function apiWith(handlers: Record<string, FakeHandler>) {
  const fake = createFakeApi(handlers);
  const client = createApiClient(TEST_API_BASE_URL, { adapter: fake.adapter });
  return { fake, api: createContentApi(client) };
}

const reply =
  (data: unknown = null): FakeHandler =>
  () => ({ status: 200, data });

describe('collection routes', () => {
  it('always sends pageSize and only the other list keys that differ from the defaults', async () => {
    const key = `GET ${COLLECTION.BY_SLUG(SLUG)}`;
    const { fake, api } = apiWith({ [key]: reply({ data: [], meta: {} }) });
    await api.list(SLUG, {
      page: 1,
      pageSize: CONTENT_LIST_PAGE_SIZE,
      sort: '-updatedAt',
      status: 'draft',
    });
    await api.list(SLUG, {
      page: 1,
      pageSize: CONTENT_LIST_PAGE_SIZE,
      sort: '-updatedAt',
      status: 'published',
    });
    await api.list(SLUG, { page: 1, pageSize: CONTENT_LIST_PAGE_SIZE, sort: '-updatedAt' });
    await api.list(SLUG, { page: 3, pageSize: 20, sort: 'title', status: 'draft' });
    expect(fake.callsTo(key).map((call): unknown => call.params)).toEqual([
      { pageSize: CONTENT_LIST_PAGE_SIZE, status: 'draft' },
      { pageSize: CONTENT_LIST_PAGE_SIZE, status: 'published' },
      { pageSize: CONTENT_LIST_PAGE_SIZE },
      { page: 3, pageSize: 20, sort: 'title', status: 'draft' },
    ]);
  });

  it('sends ordered conditions as where and join keys, never with filter', async () => {
    const key = `GET ${COLLECTION.BY_SLUG(SLUG)}`;
    const { fake, api } = apiWith({ [key]: reply({ data: [], meta: {} }) });
    await api.list(SLUG, { page: 1, pageSize: CONTENT_LIST_PAGE_SIZE, conditions: [] });
    await api.list(SLUG, {
      page: 1,
      pageSize: CONTENT_LIST_PAGE_SIZE,
      conditions: [{ join: 'and', path: 'title', op: 'contains', values: ['abc'] }],
    });
    await api.list(SLUG, {
      page: 1,
      pageSize: CONTENT_LIST_PAGE_SIZE,
      conditions: [
        { join: 'and', path: 'title', op: 'contains', values: ['a'] },
        { join: 'and', path: 'id', op: 'gt', values: ['3'] },
        { join: 'or', path: 'updatedAt', op: 'between', values: ['x', 'y'] },
      ],
    });
    const [none, one, three] = fake
      .callsTo(key)
      .map((call) => call.params as Record<string, unknown>);
    expect(none).toEqual({ pageSize: CONTENT_LIST_PAGE_SIZE });
    expect(one).toEqual({ pageSize: CONTENT_LIST_PAGE_SIZE, 'where[0][title][contains]': 'abc' });
    expect(three).toEqual({
      pageSize: CONTENT_LIST_PAGE_SIZE,
      'where[0][title][contains]': 'a',
      'where[1][id][gt]': '3',
      'join[1]': 'and',
      'where[2][updatedAt][between]': ['x', 'y'],
      'join[2]': 'or',
    });
    expect(Object.keys(three ?? {}).some((name) => name.startsWith('filter'))).toBe(false);
  });

  it('reads and writes one document at the collection routes', async () => {
    const byId = COLLECTION.BY_ID(SLUG, DOC_ID);
    const { fake, api } = apiWith({
      [`GET ${byId}`]: reply(RECORD),
      [`POST ${COLLECTION.BY_SLUG(SLUG)}`]: reply(WRITTEN),
      [`PUT ${byId}`]: reply(WRITTEN),
      [`DELETE ${byId}`]: reply(),
      [`POST ${COLLECTION.PUBLISH(SLUG, DOC_ID)}`]: reply(WRITTEN),
      [`POST ${COLLECTION.UNPUBLISH(SLUG, DOC_ID)}`]: reply(),
      [`POST ${COLLECTION.DISCARD(SLUG, DOC_ID)}`]: reply(WRITTEN),
      [`POST ${COLLECTION.PRESENCE(SLUG, DOC_ID)}`]: reply([]),
      [`POST ${COLLECTION.BULK(SLUG, 'publish')}`]: reply({ results: [] }),
    });
    expect((await api.getDocument(SLUG, DOC_ID, 'draft')).maskedFields).toEqual(['a']);
    await api.createDocument(SLUG, TREE);
    await api.updateDocument(SLUG, DOC_ID, 1, TREE);
    await api.deleteDocument(SLUG, DOC_ID);
    await api.publishDocument(SLUG, DOC_ID, 1);
    await api.unpublishDocument(SLUG, DOC_ID);
    await api.discardDocument(SLUG, DOC_ID, 1);
    await api.sendPresence(SLUG, DOC_ID);
    await api.bulk(SLUG, 'publish', [], false);
    expect(fake.calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      `get ${byId}`,
      `post ${COLLECTION.BY_SLUG(SLUG)}`,
      `put ${byId}`,
      `delete ${byId}`,
      `post ${COLLECTION.PUBLISH(SLUG, DOC_ID)}`,
      `post ${COLLECTION.UNPUBLISH(SLUG, DOC_ID)}`,
      `post ${COLLECTION.DISCARD(SLUG, DOC_ID)}`,
      `post ${COLLECTION.PRESENCE(SLUG, DOC_ID)}`,
      `post ${COLLECTION.BULK(SLUG, 'publish')}`,
    ]);
  });
});

describe('single routes', () => {
  const key = `GET ${SINGLE.BY_SLUG(SLUG)}`;

  it('reads the document with its masked paths, asking the draft only in draft mode', async () => {
    const { fake, api } = apiWith({ [key]: reply({ data: RECORD }) });
    expect((await api.getSingle(SLUG, 'draft'))?.maskedFields).toEqual(['a']);
    await api.getSingle(SLUG, 'published');
    expect(fake.callsTo(key).map((call): unknown => call.params)).toEqual([
      { status: 'draft' },
      undefined,
    ]);
  });

  it('answers null when the type has no document', async () => {
    const { api } = apiWith({ [key]: reply({ data: null }) });
    expect(await api.getSingle(SLUG, 'draft')).toBeNull();
  });

  it('writes without a document id, sending the version and expected version', async () => {
    const { fake, api } = apiWith({
      [`POST ${SINGLE.BY_SLUG(SLUG)}`]: reply(WRITTEN),
      [`PUT ${SINGLE.BY_SLUG(SLUG)}`]: reply(WRITTEN),
      [`DELETE ${SINGLE.BY_SLUG(SLUG)}`]: reply(),
      [`POST ${SINGLE.PUBLISH(SLUG)}`]: reply(WRITTEN),
      [`POST ${SINGLE.UNPUBLISH(SLUG)}`]: reply(),
      [`POST ${SINGLE.DISCARD(SLUG)}`]: reply(WRITTEN),
      [`POST ${SINGLE.PRESENCE(SLUG)}`]: reply([]),
    });
    await api.createSingle(SLUG, TREE);
    await api.updateSingle(SLUG, 4, TREE);
    await api.deleteSingle(SLUG);
    await api.publishSingle(SLUG, 4);
    await api.unpublishSingle(SLUG);
    await api.discardSingle(SLUG, 4);
    await api.presenceSingle(SLUG);
    expect(fake.calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      `post ${SINGLE.BY_SLUG(SLUG)}`,
      `put ${SINGLE.BY_SLUG(SLUG)}`,
      `delete ${SINGLE.BY_SLUG(SLUG)}`,
      `post ${SINGLE.PUBLISH(SLUG)}`,
      `post ${SINGLE.UNPUBLISH(SLUG)}`,
      `post ${SINGLE.DISCARD(SLUG)}`,
      `post ${SINGLE.PRESENCE(SLUG)}`,
    ]);
    expect(JSON.parse(String(fake.calls[1]?.data))).toEqual({ ...TREE, version: 4 });
    expect(JSON.parse(String(fake.calls[3]?.data))).toEqual({ expectedVersion: 4 });
  });
});

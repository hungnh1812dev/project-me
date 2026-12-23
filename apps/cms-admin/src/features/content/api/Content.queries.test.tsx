import { API_ENDPOINTS } from '@config/Api.endpoints';
import { focusManager, onlineManager } from '@tanstack/react-query';
import {
  createTestServices,
  renderInApp,
  reviewerPassHandlers,
  startReviewerSession,
} from '@test/RenderApp.fixture';
import { act, screen, waitFor } from '@testing-library/react';

import { CONTENT_LIST_PAGE_SIZE, CONTENT_TYPE_SCHEMA_CACHE_MS } from '../Content.constants';
import type { ListCondition } from './Content.api';
import {
  CONTENT_QUERY_KEYS,
  invalidateDocumentQueries,
  refreshContentTypeSchema,
  useContentTypeQuery,
  useDocumentListQuery,
  useDocumentQuery,
  useSingleDocumentQuery,
} from './Content.queries';

const { DOCUMENTS } = API_ENDPOINTS;
const SLUG = 'post';
const DOC_ID = 'doc_1';
const DOCUMENT_URL = `GET ${DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID)}`;
const RECORD = { documentId: DOC_ID, version: 1, values: {}, components: {}, _maskedFields: [] };

function Probe({ draftAndPublish }: { draftAndPublish: boolean }) {
  const document = useDocumentQuery(SLUG, DOC_ID, draftAndPublish, true);
  return <p>{document.isSuccess ? 'loaded' : 'loading'}</p>;
}

async function readAs(kind: 'reviewer' | 'editor', draftAndPublish: boolean) {
  const { api, services } = createTestServices({
    ...reviewerPassHandlers([SLUG]),
    [DOCUMENT_URL]: () => ({ status: 200, data: RECORD }),
  });
  if (kind === 'reviewer') startReviewerSession(services, [SLUG]);
  renderInApp(services, <Probe draftAndPublish={draftAndPublish} />);
  await screen.findByText('loaded');
  return { api, services };
}

describe('document read mode', () => {
  it('reads the draft for a caller that can write', async () => {
    const { api, services } = await readAs('editor', true);
    expect(api.callsTo(DOCUMENT_URL)[0]?.params).toEqual({ status: 'draft' });
    expect(
      services.queryClient.getQueryCache().find({
        queryKey: [...CONTENT_QUERY_KEYS.document(SLUG, DOC_ID), 'draft'],
      }),
    ).toBeDefined();
  });

  it('reads the published row for a reviewer, and keeps the mode in the key', async () => {
    const { api, services } = await readAs('reviewer', true);
    expect(api.callsTo(DOCUMENT_URL)[0]?.params).toBeUndefined();
    expect(
      services.queryClient.getQueryCache().find({
        queryKey: [...CONTENT_QUERY_KEYS.document(SLUG, DOC_ID), 'published'],
      }),
    ).toBeDefined();
  });

  it('asks for no status on a type without draft and publish', async () => {
    const { api } = await readAs('editor', false);
    expect(api.callsTo(DOCUMENT_URL)[0]?.params).toBeUndefined();
  });
});

const SINGLE_URL = `GET ${DOCUMENTS.SINGLE.BY_SLUG(SLUG)}`;
const LIST_URL = `GET ${DOCUMENTS.COLLECTION.BY_SLUG(SLUG)}`;

function SingleProbe() {
  const single = useSingleDocumentQuery(SLUG, true, true);
  return <p>{single.isSuccess ? 'loaded' : 'loading'}</p>;
}

function ListProbe({
  draftAndPublish,
  conditions,
}: {
  draftAndPublish: boolean;
  conditions?: readonly ListCondition[];
}) {
  const list = useDocumentListQuery(
    SLUG,
    1,
    CONTENT_LIST_PAGE_SIZE,
    '-updatedAt',
    draftAndPublish,
    true,
    conditions,
  );
  return <p>{list.isSuccess ? 'loaded' : 'loading'}</p>;
}

describe('single document read', () => {
  it('reads the draft of a writer and keeps the mode in the key', async () => {
    const { api, services } = createTestServices({
      ...reviewerPassHandlers([SLUG]),
      [SINGLE_URL]: () => ({ status: 200, data: { data: RECORD } }),
    });
    renderInApp(services, <SingleProbe />);
    await screen.findByText('loaded');
    expect(api.callsTo(SINGLE_URL)[0]?.params).toEqual({ status: 'draft' });
    expect(
      services.queryClient.getQueryCache().find({
        queryKey: [...CONTENT_QUERY_KEYS.single(SLUG), 'draft'],
      }),
    ).toBeDefined();
  });

  it('is refreshed with the lists of its type by a write', async () => {
    const { api, services } = createTestServices({
      ...reviewerPassHandlers([SLUG]),
      [SINGLE_URL]: () => ({ status: 200, data: { data: RECORD } }),
    });
    renderInApp(services, <SingleProbe />);
    await screen.findByText('loaded');
    await invalidateDocumentQueries(services.queryClient, SLUG);
    await waitFor(() => expect(api.callsTo(SINGLE_URL)).toHaveLength(2));
  });
});

describe('document list status', () => {
  const listOf = async (kind: 'reviewer' | 'editor', draftAndPublish: boolean) => {
    const { api, services } = createTestServices({
      ...reviewerPassHandlers([SLUG]),
      [LIST_URL]: () => ({ status: 200, data: { data: [], meta: {} } }),
    });
    if (kind === 'reviewer') startReviewerSession(services, [SLUG]);
    renderInApp(services, <ListProbe draftAndPublish={draftAndPublish} />);
    await screen.findByText('loaded');
    return api.callsTo(LIST_URL)[0]?.params as unknown;
  };

  it('asks only the draft status for a writer on the first page by update time', async () => {
    expect(await listOf('editor', true)).toEqual({
      pageSize: CONTENT_LIST_PAGE_SIZE,
      status: 'draft',
    });
  });

  it('asks only the published status for a reader', async () => {
    expect(await listOf('reviewer', true)).toEqual({
      pageSize: CONTENT_LIST_PAGE_SIZE,
      status: 'published',
    });
  });

  it('asks no status of a writer on a type without draft and publish', async () => {
    expect(await listOf('editor', false)).toEqual({ pageSize: CONTENT_LIST_PAGE_SIZE });
  });

  it('keeps the conditions in the query key and sends them', async () => {
    const { api, services } = createTestServices({
      ...reviewerPassHandlers([SLUG]),
      [LIST_URL]: () => ({ status: 200, data: { data: [], meta: {} } }),
    });
    const conditions: ListCondition[] = [{ join: 'and', path: 'id', op: 'gt', values: ['3'] }];
    renderInApp(services, <ListProbe draftAndPublish conditions={conditions} />);
    await screen.findByText('loaded');
    expect(api.callsTo(LIST_URL)[0]?.params).toEqual({
      pageSize: CONTENT_LIST_PAGE_SIZE,
      status: 'draft',
      'where[0][id][gt]': '3',
    });
    const keys = services.queryClient
      .getQueryCache()
      .findAll({ queryKey: CONTENT_QUERY_KEYS.list(SLUG) })
      .map((query) => JSON.stringify(query.queryKey));
    expect(keys[0]).toContain('"conditions":[{"join":"and","path":"id"');
  });
});

const TYPE_URL = `GET ${API_ENDPOINTS.CONTENT_TYPES.ONE(SLUG)}`;
const TYPE = { slug: SLUG, displayName: 'Post', kind: 'collection', draftAndPublish: false };

function TypeProbe() {
  const type = useContentTypeQuery(SLUG);
  return <p>{type.isSuccess ? 'type loaded' : 'type loading'}</p>;
}

function setup() {
  const { api, services } = createTestServices({
    [TYPE_URL]: () => ({ status: 200, data: TYPE }),
  });
  const view = renderInApp(
    services,
    <>
      <TypeProbe />
      <TypeProbe />
      <TypeProbe />
    </>,
  );
  return { api, services, view };
}

describe('content type schema cache (ADM-14)', () => {
  afterEach(() => {
    vi.useRealTimers();
    focusManager.setFocused(undefined);
    onlineManager.setOnline(true);
  });

  it('sends one request for three views at once', async () => {
    const { api } = setup();
    await waitFor(() => expect(screen.getAllByText('type loaded')).toHaveLength(3));
    expect(api.callsTo(TYPE_URL)).toHaveLength(1);
  });

  it('keeps the answer across a remount, a focus and a reconnect, and reads again after the length', async () => {
    const { api, services, view } = setup();
    await waitFor(() => expect(screen.getAllByText('type loaded')).toHaveLength(3));
    view.unmount();
    renderInApp(services, <TypeProbe />);
    await screen.findByText('type loaded');
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(false);
      focusManager.setFocused(true);
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
    });
    expect(api.callsTo(TYPE_URL)).toHaveLength(1);

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + CONTENT_TYPE_SCHEMA_CACHE_MS + 1 });
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await waitFor(() => expect(api.callsTo(TYPE_URL)).toHaveLength(2));
  });

  it('reads again at once after a schema save refresh', async () => {
    const { api, services } = setup();
    await waitFor(() => expect(screen.getAllByText('type loaded')).toHaveLength(3));
    await act(() => refreshContentTypeSchema(services.queryClient, SLUG));
    expect(api.callsTo(TYPE_URL)).toHaveLength(2);
  });

  it('sends nothing for a type that was never read when a save refreshes it', async () => {
    const { api, services } = createTestServices({
      [TYPE_URL]: () => ({ status: 200, data: TYPE }),
    });
    await refreshContentTypeSchema(services.queryClient, SLUG);
    expect(api.callsTo(TYPE_URL)).toHaveLength(0);
  });

  it('starts empty after a session clear', async () => {
    const { api, services, view } = setup();
    await waitFor(() => expect(screen.getAllByText('type loaded')).toHaveLength(3));
    view.unmount();
    services.queryClient.clear();
    renderInApp(services, <TypeProbe />);
    await screen.findByText('type loaded');
    expect(api.callsTo(TYPE_URL)).toHaveLength(2);
  });
});

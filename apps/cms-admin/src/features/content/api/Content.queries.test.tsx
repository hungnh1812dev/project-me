import { API_ENDPOINTS } from '@config/Api.endpoints';
import {
  createTestServices,
  renderInApp,
  reviewerPassHandlers,
  startReviewerSession,
} from '@test/RenderApp.fixture';
import { screen, waitFor } from '@testing-library/react';

import {
  CONTENT_QUERY_KEYS,
  invalidateDocumentQueries,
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

function ListProbe({ draftAndPublish }: { draftAndPublish: boolean }) {
  const list = useDocumentListQuery(SLUG, 1, '-updatedAt', draftAndPublish, true);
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
    expect(await listOf('editor', true)).toEqual({ status: 'draft' });
  });

  it('asks only the published status for a reader', async () => {
    expect(await listOf('reviewer', true)).toEqual({ status: 'published' });
  });

  it('asks no status of a writer on a type without draft and publish', async () => {
    expect(await listOf('editor', false)).toEqual({});
  });
});

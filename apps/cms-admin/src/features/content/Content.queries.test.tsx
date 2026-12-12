import { API_ENDPOINTS } from '@configs/Api.endpoints';
import {
  createTestServices,
  renderInApp,
  reviewerPassHandlers,
  startReviewerSession,
} from '@test/RenderApp.fixture';
import { screen } from '@testing-library/react';

import { CONTENT_QUERY_KEYS, useDocumentQuery } from './Content.queries';

const { DOCUMENTS } = API_ENDPOINTS;
const SLUG = 'post';
const DOC_ID = 'doc_1';
const DOCUMENT_URL = `GET ${DOCUMENTS.BY_ID(SLUG, DOC_ID)}`;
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

import { API_ENDPOINTS } from '@config/Api.endpoints';
import { contentEditPath, contentListPath, contentNewPath } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { ContentType } from '@features/content-types';
import type { FakeHandler } from '@test/FakeApi.fixture';
import {
  createTestServices,
  renderApp,
  renderInApp,
  reviewerPassHandlers,
  startReviewerSession,
  TEST_USER,
} from '@test/RenderApp.fixture';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation, useNavigate } from 'react-router';

import { SingleTypeRedirect } from './SingleTypeRedirect';

const { REFRESH, ME } = API_ENDPOINTS.AUTH;
const { CONTENT_TYPES, DOCUMENTS, ROLES } = API_ENDPOINTS;
const copy = EN_TEXT.content;
const SLUG = 'header';
const SINGLE_KEY = `GET ${DOCUMENTS.SINGLE.BY_SLUG(SLUG)}`;
const COLLECTION_DOC_KEY = `GET ${DOCUMENTS.COLLECTION.BY_ID(SLUG, 'doc_1')}`;

const SINGLE_TYPE: ContentType = {
  slug: SLUG,
  displayName: 'Header',
  kind: 'single',
  draftAndPublish: true,
  fields: [
    {
      path: 'title',
      type: 'string',
      system: false,
      component: false,
      repeatable: false,
      rootScalar: true,
      conditionKind: null,
      sensitive: false,
    },
  ],
};

const ONLY_DOCUMENT = {
  data: {
    documentId: 'doc_1',
    version: 1,
    updatedAt: '2026-10-01T10:00:00.000Z',
    values: { title: 'Saved' },
    components: {},
    _maskedFields: [],
  },
};

const typeHandlers: Record<string, FakeHandler> = {
  [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: () => ({ status: 200, data: SINGLE_TYPE }),
  [SINGLE_KEY]: () => ({ status: 200, data: ONLY_DOCUMENT }),
};

async function openAsOwner(route: string) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: TEST_USER }),
    [`GET ${ROLES.LIST}`]: () => ({ status: 200, data: { data: [] } }),
    ...typeHandlers,
  });
  await services.session.restore();
  renderApp(services, route);
  return { api };
}

// The heading shows first over the loading skeleton, then the loaded page replaces it:
// wait for the loaded document so the assertion does not hold a detached heading.
const expectSinglePageLoaded = () =>
  waitFor(() => {
    expect(
      screen.getByRole('heading', { name: copy.collection.title('Header') }),
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue(ONLY_DOCUMENT.data.values.title)).toBeInTheDocument();
  });

describe('SingleTypeRedirect', () => {
  it('sends the old edit address of a single type to its one page', async () => {
    const { api } = await openAsOwner(contentEditPath(SLUG, 'doc_1'));
    await expectSinglePageLoaded();
    expect(api.callsTo(COLLECTION_DOC_KEY)).toHaveLength(0);
    expect(api.callsTo(SINGLE_KEY)).toHaveLength(1);
  });

  it('sends the old create address of a single type to its one page', async () => {
    const { api } = await openAsOwner(contentNewPath(SLUG));
    await expectSinglePageLoaded();
    expect(api.callsTo(SINGLE_KEY)).toHaveLength(1);
  });

  it('sends a reviewer from the old address to the published read', async () => {
    const { api, services } = createTestServices({
      ...reviewerPassHandlers([SLUG]),
      ...typeHandlers,
    });
    startReviewerSession(services, [SLUG]);
    renderApp(services, contentEditPath(SLUG, 'doc_1'));
    await expectSinglePageLoaded();
    expect(api.callsTo(SINGLE_KEY)[0]?.params).toBeUndefined();
    expect(api.callsTo(COLLECTION_DOC_KEY)).toHaveLength(0);
  });

  it('replaces the old entry, so Back skips it', async () => {
    const { services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`GET ${ME}`]: () => ({ status: 200, data: TEST_USER }),
    });
    await services.session.restore();
    function Landing() {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => void navigate(-1)}>
          back
        </button>
      );
    }
    function Where() {
      return <output aria-label="where">{useLocation().pathname}</output>;
    }
    renderInApp(
      services,
      <>
        <Where />
        <Routes>
          <Route path={contentNewPath(SLUG)} element={<SingleTypeRedirect slug={SLUG} />} />
          <Route path="*" element={<Landing />} />
        </Routes>
      </>,
      { entries: ['/previous', contentNewPath(SLUG)], index: 1 },
    );
    expect(await screen.findByLabelText('where')).toHaveTextContent(contentListPath(SLUG));
    await userEvent.click(await screen.findByRole('button', { name: 'back' }));
    expect(screen.getByLabelText('where')).toHaveTextContent('/previous');
  });
});

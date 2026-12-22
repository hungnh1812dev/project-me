import { contentListPath } from '@config/App.routes';
import { API_ERROR_CODES } from '@config/Http.constants';
import { CV_PAGE_TYPE } from '@test/CvPage.fixture';
import {
  bodyOf,
  CONTENT_TYPES,
  copy,
  DOC_ID,
  DOCUMENTS,
  draft,
  open,
  SLUG,
} from '@test/DocumentEditPage.fixture';
import type { FakeHandler } from '@test/FakeApi.fixture';
import {
  createTestServices,
  findToast,
  renderApp,
  reviewerPassHandlers,
  startReviewerSession,
} from '@test/RenderApp.fixture';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const SINGLE_URL = DOCUMENTS.SINGLE.BY_SLUG(SLUG);
const GET_SINGLE = `GET ${SINGLE_URL}`;
const POST_SINGLE = `POST ${SINGLE_URL}`;
const PUT_SINGLE = `PUT ${SINGLE_URL}`;
const SINGLE_TYPE = { ...CV_PAGE_TYPE, kind: 'single' };
const typeHandler = {
  [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: () => ({ status: 200, data: SINGLE_TYPE }),
};
const actions = copy.actions;

const withDocument = (state: 'draft' | 'modified' | 'published' = 'modified') => ({
  status: 200,
  data: { data: draft({ publishState: state }) },
});

function openSingle(handlers: Record<string, FakeHandler>) {
  return open(contentListPath(SLUG), { ...typeHandler, ...handlers });
}

describe('DocumentEditPage: single type', () => {
  it('shows the create form when there is no document, with one read and no list', async () => {
    const { api } = await openSingle({
      [GET_SINGLE]: () => ({ status: 200, data: { data: null } }),
    });
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: copy.collection.title('Page CV (Type A)') }),
      ).toBeInTheDocument(),
    );
    expect(api.callsTo(GET_SINGLE)).toHaveLength(1);
    expect(api.callsTo(`GET ${DOCUMENTS.COLLECTION.BY_SLUG(SLUG)}`)).toHaveLength(0);
  });

  it('creates the document through the single route and stays on the page', async () => {
    let created = false;
    const { api } = await openSingle({
      [GET_SINGLE]: () => (created ? withDocument() : { status: 200, data: { data: null } }),
      [POST_SINGLE]: () => {
        created = true;
        return { status: 201, data: { documentId: DOC_ID, version: 1 } };
      },
    });
    await userEvent.type(await screen.findByLabelText('Position'), 'Engineer');
    await userEvent.click(screen.getByRole('button', { name: copy.save }));
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: copy.collection.title('Page CV (Type A)') }),
      ).toBeInTheDocument(),
    );
    expect(api.callsTo(POST_SINGLE)).toHaveLength(1);
    expect(bodyOf(api.callsTo(POST_SINGLE)[0])).toMatchObject({ values: { position: 'Engineer' } });
  });

  it('shows the DOCUMENT_SINGLE_EXISTS message and reloads the document that exists', async () => {
    let exists = false;
    const { api } = await openSingle({
      [GET_SINGLE]: () => (exists ? withDocument() : { status: 200, data: { data: null } }),
      [POST_SINGLE]: () => {
        exists = true;
        return {
          status: 409,
          data: { errorCode: API_ERROR_CODES.DOCUMENT_SINGLE_EXISTS, message: 'exists' },
        };
      },
    });
    await userEvent.type(await screen.findByLabelText('Position'), 'Engineer');
    await userEvent.click(screen.getByRole('button', { name: copy.save }));
    expect(await findToast(copy.errors.singleExists)).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: copy.collection.title('Page CV (Type A)') }),
      ).toBeInTheDocument(),
    );
    expect(api.callsTo(GET_SINGLE).length).toBeGreaterThan(1);
  });

  it('saves with the loaded version and no document id', async () => {
    const { api } = await openSingle({
      [GET_SINGLE]: () => withDocument(),
      [PUT_SINGLE]: () => ({ status: 200, data: { documentId: DOC_ID, version: 4 } }),
    });
    await userEvent.type(await screen.findByLabelText('Position'), '!');
    await userEvent.click(screen.getByRole('button', { name: copy.save }));
    await waitFor(() => expect(api.callsTo(PUT_SINGLE)).toHaveLength(1));
    expect(bodyOf(api.callsTo(PUT_SINGLE)[0])).toMatchObject({ version: 3 });
  });

  it('resolves a version conflict in the merge dialog through the single route', async () => {
    const puts: unknown[] = [];
    await openSingle({
      [GET_SINGLE]: () => withDocument(),
      [PUT_SINGLE]: (config) => {
        puts.push(bodyOf(config));
        return puts.length === 1
          ? {
              status: 409,
              data: {
                errorCode: API_ERROR_CODES.DOCUMENT_VERSION_CONFLICT,
                details: {
                  currentVersion: 5,
                  server: { values: { position: 'Lead' }, components: {}, _maskedFields: [] },
                  submitted: {
                    values: { position: 'Engineer!' },
                    components: {},
                    _maskedFields: [],
                  },
                  diff: [
                    {
                      path: 'values.position',
                      change: 'changed',
                      server: 'Lead',
                      submitted: 'Engineer!',
                    },
                  ],
                },
              },
            }
          : { status: 200, data: { documentId: DOC_ID, version: 6 } };
      },
    });
    await userEvent.type(await screen.findByLabelText('Position'), '!');
    await userEvent.click(screen.getByRole('button', { name: copy.save }));
    const dialog = await screen.findByRole('dialog', { name: copy.conflict.title });
    await userEvent.click(within(dialog).getByRole('button', { name: copy.conflict.save }));
    await waitFor(() => expect(puts).toHaveLength(2));
    expect(puts[1]).toMatchObject({ version: 5 });
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: copy.conflict.title })).not.toBeInTheDocument(),
    );
  });

  it('publishes, unpublishes and discards through the single routes', async () => {
    const publish = `POST ${DOCUMENTS.SINGLE.PUBLISH(SLUG)}`;
    const unpublish = `POST ${DOCUMENTS.SINGLE.UNPUBLISH(SLUG)}`;
    const discard = `POST ${DOCUMENTS.SINGLE.DISCARD(SLUG)}`;
    const { api } = await openSingle({
      [GET_SINGLE]: () => withDocument('modified'),
      [publish]: () => ({ status: 200, data: { documentId: DOC_ID, version: 3 } }),
      [unpublish]: () => ({ status: 204, data: null }),
      [discard]: () => ({ status: 200, data: { documentId: DOC_ID, version: 4 } }),
    });
    await userEvent.click(await screen.findByRole('button', { name: actions.publish }));
    await findToast(actions.published);
    expect(bodyOf(api.callsTo(publish)[0])).toEqual({ expectedVersion: 3 });

    await userEvent.click(screen.getByRole('button', { name: actions.moreActions }));
    await userEvent.click(await screen.findByRole('menuitem', { name: actions.unpublish }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: actions.unpublishDialog.confirm,
      }),
    );
    await findToast(actions.unpublished);
    expect(api.callsTo(unpublish)).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: actions.moreActions }));
    await userEvent.click(await screen.findByRole('menuitem', { name: actions.discard }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: actions.discardDialog.confirm,
      }),
    );
    await findToast(actions.discarded);
    expect(bodyOf(api.callsTo(discard)[0])).toEqual({ expectedVersion: 3 });
  });

  it('sends the presence heartbeat to the single route', async () => {
    const presence = `POST ${DOCUMENTS.SINGLE.PRESENCE(SLUG)}`;
    const { api } = await openSingle({
      [GET_SINGLE]: () => withDocument(),
      [presence]: () => ({ status: 200, data: [] }),
    });
    await screen.findByLabelText('Position');
    await waitFor(() => expect(api.callsTo(presence)).toHaveLength(1));
  });

  it('shows the forbidden notice, not the not-found text, on a 403', async () => {
    await openSingle({
      [GET_SINGLE]: () => ({ status: 403, data: { errorCode: 'FORBIDDEN' } }),
    });
    expect(await screen.findByText(copy.collection.forbidden)).toBeInTheDocument();
    expect(screen.queryByText(copy.documentNotFound)).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: copy.collection.title('Page CV (Type A)') }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/^(New|Edit) /)).not.toBeInTheDocument();
  });

  it('shows the plain name as the heading for a writer on an existing document', async () => {
    await openSingle({ [GET_SINGLE]: () => withDocument() });
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: copy.collection.title('Page CV (Type A)') }),
      ).toBeInTheDocument(),
    );
  });

  it('shows the plain name as the heading to a reviewer on an existing document', async () => {
    const { services } = createTestServices({
      ...reviewerPassHandlers([SLUG]),
      ...typeHandler,
      [GET_SINGLE]: () => withDocument('published'),
    });
    startReviewerSession(services, [SLUG]);
    renderApp(services, contentListPath(SLUG));
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: copy.collection.title('Page CV (Type A)') }),
      ).toBeInTheDocument(),
    );
    expect(screen.queryByText(/^(New|Edit) /)).not.toBeInTheDocument();
  });

  it('still shows the not-found text on a 404', async () => {
    await openSingle({
      [GET_SINGLE]: () => ({ status: 404, data: { errorCode: 'NOT_FOUND' } }),
    });
    expect(await screen.findByText(copy.documentNotFound)).toBeInTheDocument();
    expect(screen.queryByText(copy.collection.forbidden)).not.toBeInTheDocument();
  });
});

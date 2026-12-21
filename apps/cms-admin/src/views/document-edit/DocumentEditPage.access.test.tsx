import { contentEditPath } from '@config/App.routes';
import {
  bodyOf,
  CONTENT_TYPES,
  copy,
  DOC_ID,
  DOCUMENTS,
  draft,
  open,
  SLUG,
  typeHandler,
} from '@test/DocumentEditPage.fixture';
import type { FakeHandler } from '@test/FakeApi.fixture';
import {
  createTestServices,
  renderApp,
  reviewerPassHandlers,
  startReviewerSession,
} from '@test/RenderApp.fixture';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

describe('DocumentEditPage: reviewer', () => {
  function openAsReviewer(handlers: Record<string, FakeHandler>) {
    const { api, services } = createTestServices({
      ...reviewerPassHandlers([SLUG]),
      [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: typeHandler,
      ...handlers,
    });
    startReviewerSession(services, [SLUG]);
    renderApp(services, contentEditPath(SLUG, DOC_ID));
    return { api };
  }
  const documentUrl = `GET ${DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID)}`;

  it('reads the published document with no presence call and no action', async () => {
    const { api } = openAsReviewer({
      [documentUrl]: () => ({ status: 200, data: draft() }),
    });
    expect(await screen.findByLabelText('Position')).toBeDisabled();
    expect(api.callsTo(documentUrl)[0]?.params).toBeUndefined();
    expect(api.callsTo(`POST ${DOCUMENTS.COLLECTION.PRESENCE(SLUG, DOC_ID)}`)).toHaveLength(0);
    expect(screen.getByText(copy.descriptionReadOnly)).toBeInTheDocument();
    for (const name of [
      copy.save,
      copy.actions.publish,
      copy.actions.unpublish,
      copy.actions.discard,
    ]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('shows the not-found view for a document that was never published', async () => {
    openAsReviewer({ [documentUrl]: () => ({ status: 404 }) });
    expect(await screen.findByText(copy.documentNotFound)).toBeInTheDocument();
  });

  it('keeps a masked field read-only', async () => {
    openAsReviewer({
      [documentUrl]: () => ({ status: 200, data: draft({ _maskedFields: ['position'] }) }),
    });
    expect(await screen.findByLabelText('Position')).toBeDisabled();
  });

  it('shows a masked field the type view lacks as a locked field', async () => {
    openAsReviewer({
      [documentUrl]: () => ({ status: 200, data: draft({ _maskedFields: ['phone'] }) }),
    });
    const phone = await screen.findByLabelText('Phone');
    expect(phone).toHaveValue(copy.protectedValue);
    expect(phone).toHaveAttribute('readonly');
    expect(screen.getAllByRole('textbox', { name: 'Phone' })).toHaveLength(1);
  });
});

describe('DocumentEditPage: masked field the type view lacks', () => {
  it('shows it locked to an editor and sends no masked path on save', async () => {
    const { api } = await open(contentEditPath(SLUG, DOC_ID), {
      [`GET ${DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID)}`]: () => ({
        status: 200,
        data: draft({ _maskedFields: ['phone'] }),
      }),
      [`PUT ${DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID)}`]: () => ({
        status: 200,
        data: { documentId: DOC_ID, version: 4 },
      }),
    });
    expect(await screen.findByLabelText('Phone')).toHaveValue(copy.protectedValue);
    await userEvent.type(screen.getByLabelText('Position'), '!');
    await userEvent.click(screen.getByRole('button', { name: copy.save }));
    await waitFor(() =>
      expect(api.callsTo(`PUT ${DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID)}`)).toHaveLength(1),
    );
    expect(bodyOf(api.callsTo(`PUT ${DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID)}`)[0])).toEqual({
      version: 3,
      values: { position: 'Engineer!' },
    });
  });
});

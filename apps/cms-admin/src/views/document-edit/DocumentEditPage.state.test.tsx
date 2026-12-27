import { contentEditPath, contentNewPath } from '@config/App.routes';
import { CONTENT_QUERY_KEYS } from '@features/content/api/Content.queries';
import {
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
import { createTestServices, findToast, renderInApp } from '@test/RenderApp.fixture';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, Navigate, Route, Routes } from 'react-router';
import { vi } from 'vitest';

import { DocumentEditPage } from './DocumentEditPage';

describe('DocumentEditPage: cache after a write', () => {
  const draftKey = `GET ${DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID)}`;

  function invalidatedKeys(spy: ReturnType<typeof vi.fn>) {
    return spy.mock.calls.map(([filters]) => (filters as { queryKey: unknown }).queryKey);
  }

  it('a create marks the type lists stale', async () => {
    const { services } = await open(contentNewPath(SLUG), {
      [`POST ${DOCUMENTS.COLLECTION.BY_SLUG(SLUG)}`]: () => ({
        status: 201,
        data: { documentId: DOC_ID, version: 1 },
      }),
      [draftKey]: () => ({ status: 200, data: draft() }),
    });
    const spy = vi.spyOn(services.queryClient, 'invalidateQueries');
    await userEvent.type(await screen.findByLabelText('Position'), 'Engineer');
    await userEvent.click(screen.getByRole('button', { name: copy.save }));
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: copy.collection.title('Page CV (Type A)') }),
      ).toBeInTheDocument(),
    );
    expect(invalidatedKeys(spy)).toContainEqual(CONTENT_QUERY_KEYS.list(SLUG));
  });

  it('an update marks the type lists and the draft stale', async () => {
    const { services } = await open(contentEditPath(SLUG, DOC_ID), {
      [draftKey]: () => ({ status: 200, data: draft() }),
      [`PUT ${DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID)}`]: () => ({
        status: 200,
        data: { documentId: DOC_ID, version: 4 },
      }),
    });
    const spy = vi.spyOn(services.queryClient, 'invalidateQueries');
    const position = await screen.findByLabelText('Position');
    await userEvent.clear(position);
    await userEvent.type(position, 'Lead');
    await userEvent.click(screen.getByRole('button', { name: copy.save }));
    await findToast(copy.saved);
    await waitFor(() => {
      expect(invalidatedKeys(spy)).toContainEqual(CONTENT_QUERY_KEYS.list(SLUG));
      expect(invalidatedKeys(spy)).toContainEqual(CONTENT_QUERY_KEYS.document(SLUG, DOC_ID));
    });
  });
});

describe('DocumentEditPage: edits during a write', () => {
  const draftKey = `GET ${DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID)}`;

  it('locks the fields from Save until the saved draft is loaded', async () => {
    let version = 3;
    let position = 'Engineer';
    let releaseDraft = () => {};
    const { api } = await open(contentEditPath(SLUG, DOC_ID), {
      [draftKey]: async () => {
        if (version === 4) await new Promise<void>((resolve) => (releaseDraft = resolve));
        return { status: 200, data: draft({ version, values: { position } }) };
      },
      [`PUT ${DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID)}`]: () => {
        version = 4;
        position = 'Lead';
        return { status: 200, data: { documentId: DOC_ID, version } };
      },
    });
    const field = await screen.findByLabelText('Position');
    expect(field).toBeEnabled();
    await userEvent.clear(field);
    await userEvent.type(field, 'Lead');
    await userEvent.click(screen.getByRole('button', { name: copy.save }));

    await waitFor(() => expect(api.callsTo(draftKey)).toHaveLength(2));
    expect(screen.getByLabelText('Position')).toBeDisabled();
    // `inert` also locks the rich text editor, which a disabled fieldset does not reach.
    expect(screen.getByLabelText('Position').closest('fieldset')).toHaveAttribute('inert');

    releaseDraft();
    await waitFor(() => expect(screen.getByLabelText('Position')).toBeEnabled());
    expect(screen.getByLabelText('Position')).toHaveValue('Lead');
    expect(screen.getByLabelText('Position').closest('fieldset')).not.toHaveAttribute('inert');
  });
});

describe('DocumentEditPage: form key', () => {
  const OTHER_SLUG = 'note';
  const otherType = {
    slug: OTHER_SLUG,
    displayName: 'Note',
    kind: 'collection',
    draftAndPublish: false,
    fields: [
      {
        path: 'title',
        type: 'string',
        system: false,
        component: false,
        width: 'full',
        repeatable: false,
        rootScalar: true,
        conditionKind: null,
        sensitive: false,
        default: 'Untitled note',
      },
    ],
  };

  function openWithLink(handlers: Record<string, FakeHandler> = {}) {
    const { api, services } = createTestServices({
      [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: typeHandler,
      [`GET ${CONTENT_TYPES.ONE(OTHER_SLUG)}`]: () => ({ status: 200, data: otherType }),
      ...handlers,
    });
    renderInApp(
      services,
      <>
        <Link to={contentNewPath(OTHER_SLUG)}>go to note</Link>
        <Routes>
          <Route path="/" element={<Navigate to={contentNewPath(SLUG)} replace />} />
          <Route path="/content/:slug/new" element={<DocumentEditPage />} />
        </Routes>
      </>,
    );
    return { api, services };
  }

  it('a create form of another type starts from that type, not the typed values', async () => {
    const { services } = openWithLink();
    // Cached before the move, so the form never sees a loading gap between the two types.
    services.queryClient.setQueryData(CONTENT_QUERY_KEYS.type(OTHER_SLUG), otherType);
    await userEvent.type(await screen.findByLabelText('Position'), 'Engineer');
    await userEvent.click(screen.getByRole('link', { name: 'go to note' }));

    expect(await screen.findByLabelText('Title')).toHaveValue('Untitled note');
    expect(screen.queryByDisplayValue('Engineer')).not.toBeInTheDocument();
  });

  it('keeps typed values when a background refetch returns the same draft version', async () => {
    const draftKey = `GET ${DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID)}`;
    const { services } = await open(contentEditPath(SLUG, DOC_ID), {
      [draftKey]: () => ({ status: 200, data: draft() }),
    });
    const position = await screen.findByLabelText('Position');
    await userEvent.clear(position);
    await userEvent.type(position, 'Lead');
    await services.queryClient.refetchQueries({
      queryKey: CONTENT_QUERY_KEYS.document(SLUG, DOC_ID),
    });
    expect(screen.getByLabelText('Position')).toHaveValue('Lead');
  });
});

describe('DocumentEditPage: panel header (CE-18)', () => {
  const draftKey = `GET ${DOCUMENTS.COLLECTION.BY_ID(SLUG, DOC_ID)}`;
  const NAME = 'Page CV (Type A)';

  it('holds the plain name and the actions before the fields, with no action bar after them', async () => {
    await open(contentEditPath(SLUG, DOC_ID), {
      [draftKey]: () => ({ status: 200, data: draft() }),
    });
    const position = await screen.findByLabelText('Position');
    const heading = screen.getByRole('heading', { name: NAME });
    const actions = screen.getByRole('group', { name: copy.actions.group });
    expect(heading.className).toContain('truncate');
    expect(heading).toHaveTextContent(new RegExp(`^${NAME.replace(/[()]/g, '\\$&')}$`));
    expect(
      heading.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      actions.compareDocumentPosition(position) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getAllByRole('group', { name: copy.actions.group })).toHaveLength(1);
  });

  it('shows the plain name on the create form', async () => {
    await open(contentNewPath(SLUG));
    await screen.findByLabelText('Position');
    expect(screen.getByRole('heading', { name: NAME })).toBeInTheDocument();
    expect(screen.queryByText(/^(New|Edit) /)).not.toBeInTheDocument();
  });
});

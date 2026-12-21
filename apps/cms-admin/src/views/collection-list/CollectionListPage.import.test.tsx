import {
  bodyOf,
  bulk,
  DOCUMENTS,
  LIST_KEY,
  open,
  page,
  rows5,
  SLUG,
} from '@test/CollectionListPage.fixture';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

describe('CollectionListPage: import', () => {
  const CREATE = `POST ${DOCUMENTS.COLLECTION.BULK(SLUG, 'create')}`;

  async function openImport(handlers: Record<string, FakeHandler> = {}) {
    const result = await open({
      [LIST_KEY]: () => ({ status: 200, data: page(rows5) }),
      ...handlers,
    });
    await screen.findByRole('link', { name: 'Post 1' });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: bulk.import }));
    const dialog = await screen.findByRole('dialog');
    return { ...result, user, dialog };
  }

  function paste(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement, text: string) {
    const box = within(dialog).getByRole('textbox');
    return user.click(box).then(() => user.paste(text));
  }

  it('returns focus to the Import button after Escape', async () => {
    const { user } = await openImport();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.getByRole('button', { name: bulk.import })).toHaveFocus());
  });

  it('pastes into the code editor', async () => {
    const { dialog } = await openImport();
    const box = within(dialog).getByRole('textbox');
    expect(box.closest('[data-slot="json-code-editor"]')).not.toBeNull();
  });

  it('rejects text that is not a JSON array before sending', async () => {
    const { api, user, dialog } = await openImport();
    await paste(user, dialog, '{"values":{}}');
    await user.click(within(dialog).getByRole('button', { name: /^Import/ }));
    expect(await within(dialog).findByText(bulk.importDialog.notArray)).toBeInTheDocument();
    expect(api.callsTo(CREATE)).toHaveLength(0);
  });

  it('imports items and closes with a notice', async () => {
    const { api, user, dialog } = await openImport({
      [CREATE]: () => ({
        status: 200,
        data: {
          atomic: false,
          succeeded: 2,
          failed: 0,
          results: [
            { index: 0, status: 'ok', documentId: 'a', version: 1 },
            { index: 1, status: 'ok', documentId: 'b', version: 1 },
          ],
        },
      }),
    });
    await paste(user, dialog, '[{"values":{"title":"A"}},{"values":{"title":"B"}}]');
    await user.click(
      within(dialog).getByRole('button', {
        name: bulk.importDialog.submit(2),
      }),
    );
    expect(await screen.findByText(bulk.importDialog.created(2))).toBeInTheDocument();
    expect(bodyOf(api.callsTo(CREATE)[0])).toEqual({
      atomic: false,
      items: [{ values: { title: 'A' } }, { values: { title: 'B' } }],
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('lists the failed items and keeps only them in the text', async () => {
    const { user, dialog } = await openImport({
      [CREATE]: () => ({
        status: 200,
        data: {
          atomic: false,
          succeeded: 1,
          failed: 1,
          results: [
            { index: 0, status: 'ok', documentId: 'a', version: 1 },
            {
              index: 1,
              status: 'error',
              statusCode: 400,
              errorCode: 'DOCUMENT_INVALID',
              message: 'title is required',
            },
          ],
        },
      }),
    });
    await paste(user, dialog, '[{"values":{"title":"A"}},{"values":{}}]');
    await user.click(
      within(dialog).getByRole('button', {
        name: bulk.importDialog.submit(2),
      }),
    );
    expect(
      await within(dialog).findByText(bulk.importDialog.itemError(2, 'title is required')),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(bulk.importDialog.partial(1, 1))).toBeInTheDocument();
    const box = within(dialog).getByRole<HTMLTextAreaElement>('textbox');
    expect(JSON.parse(box.value)).toEqual([{ values: {} }]);
  });

  it('says nothing was created when an atomic import fails', async () => {
    const { api, user, dialog } = await openImport({
      [CREATE]: () => ({
        status: 400,
        data: {
          errorCode: 'DOCUMENT_INVALID',
          message: 'title is required',
          details: { index: 2, details: {} },
        },
      }),
    });
    await paste(user, dialog, '[{"values":{"title":"A"}},{"values":{"title":"B"}},{"values":{}}]');
    await user.click(within(dialog).getByLabelText(bulk.importDialog.atomic));
    await user.click(
      within(dialog).getByRole('button', {
        name: bulk.importDialog.submit(3),
      }),
    );
    expect(
      await within(dialog).findByText(bulk.importDialog.atomicFailed(3, 'title is required')),
    ).toBeInTheDocument();
    expect(bodyOf(api.callsTo(CREATE)[0]).atomic).toBe(true);
  });
});

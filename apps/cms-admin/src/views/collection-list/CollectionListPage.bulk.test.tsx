import { EN_TEXT } from '@config/locales/en';
import {
  bodyOf,
  bulk,
  copy,
  DOCUMENTS,
  LIST_KEY,
  open,
  page,
  row,
  rows5,
  SLUG,
} from '@test/CollectionListPage.fixture';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

describe('CollectionListPage: bulk actions', () => {
  async function selectFive() {
    const user = userEvent.setup();
    for (const n of [1, 2, 3, 4, 5]) {
      await user.click(screen.getByRole('checkbox', { name: `Select Post ${n}` }));
    }
    return user;
  }

  it('shows the new states after a bulk publish refetches the list', async () => {
    let published = false;
    await open({
      [LIST_KEY]: () => ({
        status: 200,
        data: page(rows5.map((r) => ({ ...r, publishState: published ? 'published' : 'draft' }))),
      }),
      [`POST ${DOCUMENTS.COLLECTION.BULK(SLUG, 'publish')}`]: () => {
        published = true;
        return {
          status: 200,
          data: {
            atomic: false,
            succeeded: 5,
            failed: 0,
            results: rows5.map((r, index) => ({ index, status: 'ok', documentId: r.documentId })),
          },
        };
      },
    });
    await screen.findByRole('link', { name: 'Post 1' });
    expect(screen.getAllByText(EN_TEXT.content.publishState.draft)).toHaveLength(5);
    const user = await selectFive();
    await user.click(screen.getByRole('button', { name: bulk.publish(5) }));
    await waitFor(() =>
      expect(screen.getAllByText(EN_TEXT.content.publishState.published)).toHaveLength(5),
    );
  });

  it('publishes five selected rows with their versions', async () => {
    const { api } = await open({
      [LIST_KEY]: () => ({ status: 200, data: page(rows5) }),
      [`POST ${DOCUMENTS.COLLECTION.BULK(SLUG, 'publish')}`]: () => ({
        status: 200,
        data: {
          atomic: false,
          succeeded: 5,
          failed: 0,
          results: rows5.map((r, index) => ({
            index,
            status: 'ok',
            documentId: r.documentId,
          })),
        },
      }),
    });
    await screen.findByRole('link', { name: 'Post 1' });
    const user = await selectFive();
    expect(screen.getByText(bulk.selected(5))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: bulk.publish(5) }));

    expect(await screen.findByText(bulk.summary.publish(5, 5))).toBeInTheDocument();
    const body = bodyOf(api.callsTo(`POST ${DOCUMENTS.COLLECTION.BULK(SLUG, 'publish')}`)[0]);
    expect(body.atomic).toBe(false);
    expect(body.items).toEqual(
      rows5.map((r) => ({
        documentId: r.documentId,
        expectedVersion: r.version,
      })),
    );
    expect(screen.queryByRole('region', { name: bulk.region })).not.toBeInTheDocument();
  });

  it('reports per-item failures and keeps the failed rows selected', async () => {
    await open({
      [LIST_KEY]: () => ({ status: 200, data: page(rows5) }),
      [`POST ${DOCUMENTS.COLLECTION.BULK(SLUG, 'publish')}`]: () => ({
        status: 200,
        data: {
          atomic: false,
          succeeded: 1,
          failed: 1,
          results: [
            { index: 0, status: 'ok', documentId: 'doc_1' },
            {
              index: 1,
              status: 'error',
              statusCode: 409,
              errorCode: 'DOCUMENT_VERSION_CONFLICT',
              message: 'conflict',
            },
          ],
        },
      }),
    });
    await screen.findByRole('link', { name: 'Post 1' });
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: 'Select Post 1' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Post 2' }));
    await user.click(screen.getByRole('button', { name: bulk.publish(2) }));

    expect(await screen.findByText(bulk.summary.publish(1, 2))).toBeInTheDocument();
    expect(
      screen.getByText(bulk.summary.failedItem('Post 2', bulk.itemErrors.conflict)),
    ).toBeInTheDocument();
    expect(screen.getByText(bulk.selected(1))).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select Post 2' })).toBeChecked();
  });

  it('shows a request-level failure', async () => {
    await open({
      [LIST_KEY]: () => ({ status: 200, data: page(rows5) }),
      [`POST ${DOCUMENTS.COLLECTION.BULK(SLUG, 'unpublish')}`]: () => ({
        status: 403,
        data: { errorCode: 'FORBIDDEN' },
      }),
    });
    await screen.findByRole('link', { name: 'Post 1' });
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: 'Select Post 1' }));
    await user.click(screen.getByRole('button', { name: bulk.unpublish(1) }));
    expect(await screen.findByText(bulk.errors.forbidden)).toBeInTheDocument();
  });

  it('asks before deleting and names the count on the button', async () => {
    const { api } = await open({
      [LIST_KEY]: () => ({ status: 200, data: page(rows5) }),
      [`POST ${DOCUMENTS.COLLECTION.BULK(SLUG, 'delete')}`]: () => ({
        status: 200,
        data: {
          atomic: false,
          succeeded: 2,
          failed: 0,
          results: [
            { index: 0, status: 'ok', documentId: 'doc_1' },
            { index: 1, status: 'ok', documentId: 'doc_2' },
          ],
        },
      }),
    });
    await screen.findByRole('link', { name: 'Post 1' });
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: 'Select Post 1' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Post 2' }));
    await user.click(screen.getByRole('button', { name: bulk.delete(2) }));

    const dialog = await screen.findByRole('dialog');
    expect(api.callsTo(`POST ${DOCUMENTS.COLLECTION.BULK(SLUG, 'delete')}`)).toHaveLength(0);
    await user.click(
      within(dialog).getByRole('button', {
        name: bulk.deleteDialog.confirm(2),
      }),
    );
    expect(await screen.findByText(bulk.summary.delete(2, 2))).toBeInTheDocument();
    expect(
      bodyOf(api.callsTo(`POST ${DOCUMENTS.COLLECTION.BULK(SLUG, 'delete')}`)[0]).items,
    ).toEqual([{ documentId: 'doc_1' }, { documentId: 'doc_2' }]);
  });

  it('returns focus to the Delete button after Escape', async () => {
    await open({ [LIST_KEY]: () => ({ status: 200, data: page(rows5) }) });
    await screen.findByRole('link', { name: 'Post 1' });
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: 'Select Post 1' }));
    const button = screen.getByRole('button', { name: bulk.delete(1) });
    await user.click(button);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(button).toHaveFocus());
  });

  it.each([
    ['drafts', ['draft', 'draft'], { publish: true, unpublish: false }],
    ['published documents', ['published', 'published'], { publish: false, unpublish: true }],
    ['a modified document', ['modified'], { publish: true, unpublish: true }],
    [
      'a draft and a published document',
      ['draft', 'published'],
      { publish: true, unpublish: true },
    ],
  ] as const)('enables only the actions that fit %s', async (_, states, on) => {
    const rows = states.map((publishState, index) => row(index + 1, { publishState }));
    await open({ [LIST_KEY]: () => ({ status: 200, data: page(rows) }) });
    await screen.findByRole('link', { name: 'Post 1' });
    await userEvent.click(screen.getByRole('checkbox', { name: copy.selectAll }));
    const count = rows.length;
    expect(screen.getByRole('button', { name: bulk.publish(count) })).toHaveProperty(
      'disabled',
      !on.publish,
    );
    expect(screen.getByRole('button', { name: bulk.unpublish(count) })).toHaveProperty(
      'disabled',
      !on.unpublish,
    );
    expect(screen.getByRole('button', { name: bulk.delete(count) })).toBeEnabled();
  });

  it('selects every row of the page from the header checkbox', async () => {
    await open({ [LIST_KEY]: () => ({ status: 200, data: page(rows5) }) });
    await screen.findByRole('link', { name: 'Post 1' });
    await userEvent.click(screen.getByRole('checkbox', { name: copy.selectAll }));
    expect(screen.getByText(bulk.selected(5))).toBeInTheDocument();
  });
});

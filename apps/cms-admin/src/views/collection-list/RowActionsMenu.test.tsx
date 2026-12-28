import { EN_TEXT } from '@config/locales/en';
import type { DocumentListItem } from '@features/content/api/Content.api';
import {
  CONTENT_TYPES,
  copy,
  DOCUMENTS,
  LIST_KEY,
  open,
  page,
  POST_TYPE,
  row,
  SLUG,
  typeHandler,
} from '@test/CollectionListPage.fixture';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const actions = copy.rowActions;
const lifecycle = EN_TEXT.content.actions;
const { COLLECTION } = DOCUMENTS;
const DELETE_KEY = (n: number) => `DELETE ${COLLECTION.BY_ID(SLUG, `doc_${n}`)}`;
const PUBLISH_KEY = (n: number) => `POST ${COLLECTION.PUBLISH(SLUG, `doc_${n}`)}`;
const UNPUBLISH_KEY = (n: number) => `POST ${COLLECTION.UNPUBLISH(SLUG, `doc_${n}`)}`;

const menuButton = (n: number) =>
  screen.getByRole('button', { name: actions.menuLabel(`Post ${n}`) });
const itemNames = () => screen.getAllByRole('menuitem').map((item) => item.textContent);

const STATES = [
  row(1, { publishState: 'draft' }),
  row(2, { publishState: 'modified' }),
  row(3, { publishState: 'published' }),
];

async function openList(handlers: Record<string, FakeHandler> = {}) {
  let rows: DocumentListItem[] = STATES;
  const opened = await open({
    [LIST_KEY]: () => ({ status: 200, data: page(rows) }),
    ...handlers,
  });
  await screen.findByRole('link', { name: 'Post 1' });
  return { ...opened, setRows: (next: DocumentListItem[]) => (rows = next) };
}

describe('RowActionsMenu: items', () => {
  it('lists Edit, Publish, Unpublish and Delete with the edit page states, disabled ones kept', async () => {
    const user = userEvent.setup();
    await openList();
    await user.click(menuButton(1));
    expect(itemNames()).toEqual([actions.edit, actions.publish, actions.unpublish, actions.delete]);
    expect(screen.getByRole('menuitem', { name: actions.edit })).toHaveAttribute(
      'href',
      '/content/post/doc_1',
    );
    expect(screen.getByRole('menuitem', { name: actions.publish })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('menuitem', { name: actions.unpublish })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });

  it('gives Unpublish the destructive tone of Delete and leaves Publish and Edit plain', async () => {
    const user = userEvent.setup();
    await openList();
    await user.click(menuButton(3));
    expect(screen.getByRole('menuitem', { name: actions.unpublish })).toHaveAttribute(
      'data-variant',
      'destructive',
    );
    expect(screen.getByRole('menuitem', { name: actions.delete })).toHaveAttribute(
      'data-variant',
      'destructive',
    );
    expect(screen.getByRole('menuitem', { name: actions.publish })).toHaveAttribute(
      'data-variant',
      'default',
    );
  });

  it('enables Unpublish and disables Publish on a published document', async () => {
    const user = userEvent.setup();
    await openList();
    await user.click(menuButton(3));
    expect(screen.getByRole('menuitem', { name: actions.publish })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('menuitem', { name: actions.unpublish })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('shows only Edit and Delete for a type without draft and publish', async () => {
    const user = userEvent.setup();
    await open({
      [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: typeHandler({ ...POST_TYPE, draftAndPublish: false }),
      [LIST_KEY]: () => ({ status: 200, data: page([row(1)]) }),
    });
    await screen.findByRole('link', { name: 'Post 1' });
    await user.click(menuButton(1));
    expect(itemNames()).toEqual([actions.edit, actions.delete]);
  });

  it('shows no button and no Actions column when the caller holds no action right', async () => {
    await open(
      { [LIST_KEY]: () => ({ status: 200, data: page(STATES) }) },
      {
        role: 'viewer',
        rolePermissions: [
          {
            subject: SLUG,
            action: 'read',
            readableFields: null,
            writableFields: null,
            conditions: null,
          },
        ],
      },
    );
    await screen.findByRole('link', { name: 'Post 1' });
    expect(screen.queryByRole('button', { name: /Row actions for/ })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: actions.header })).toBeNull();
  });

  it('puts the Actions column last with a visually hidden header', async () => {
    await openList();
    const headers = screen.getAllByRole('columnheader');
    expect(headers.at(-1)).toHaveTextContent(actions.header);
    expect(within(headers.at(-1) as HTMLElement).getByText(actions.header)).toHaveClass('sr-only');
  });
});

describe('RowActionsMenu: publish', () => {
  it('publishes at once with the row version, shows a toast and reloads the list', async () => {
    const user = userEvent.setup();
    const { api, setRows } = await openList({
      [PUBLISH_KEY(1)]: () => ({ status: 200, data: { documentId: 'doc_1', version: 1 } }),
    });
    setRows([row(1, { publishState: 'published' }), ...STATES.slice(1)]);
    await user.click(menuButton(1));
    await user.click(screen.getByRole('menuitem', { name: actions.publish }));
    expect(await screen.findByText(actions.published('Post 1'))).toBeInTheDocument();
    expect(JSON.parse(String(api.callsTo(PUBLISH_KEY(1))[0]?.data))).toEqual({
      expectedVersion: 1,
    });
    await waitFor(() => expect(api.callsTo(LIST_KEY).length).toBeGreaterThan(1));
    await waitFor(() =>
      expect(
        within(screen.getAllByRole('row')[1] as HTMLElement).getByText(
          EN_TEXT.content.publishState.published,
        ),
      ).toBeInTheDocument(),
    );
    expect(menuButton(1)).toHaveFocus();
  });

  it('shows the conflict toast and reloads the list on a stale version', async () => {
    const user = userEvent.setup();
    const { api } = await openList({
      [PUBLISH_KEY(1)]: () => ({
        status: 409,
        data: { errorCode: 'DOCUMENT_VERSION_CONFLICT', details: { currentVersion: 5 } },
      }),
    });
    const before = api.callsTo(LIST_KEY).length;
    await user.click(menuButton(1));
    await user.click(screen.getByRole('menuitem', { name: actions.publish }));
    expect(await screen.findByText(actions.conflict('Post 1'))).toBeInTheDocument();
    await waitFor(() => expect(api.callsTo(LIST_KEY).length).toBeGreaterThan(before));
  });
});

describe('RowActionsMenu: confirms', () => {
  it('unpublishes only after the confirm, with the edit page dialog copy, and refocuses the row button', async () => {
    const user = userEvent.setup();
    const { api } = await openList({ [UNPUBLISH_KEY(3)]: () => ({ status: 204 }) });
    await user.click(menuButton(3));
    await user.click(screen.getByRole('menuitem', { name: actions.unpublish }));
    const dialog = await screen.findByRole('dialog', { name: lifecycle.unpublishDialog.title });
    expect(api.callsTo(UNPUBLISH_KEY(3))).toHaveLength(0);
    await user.click(
      within(dialog).getByRole('button', { name: lifecycle.unpublishDialog.cancel }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.callsTo(UNPUBLISH_KEY(3))).toHaveLength(0);
    expect(menuButton(3)).toHaveFocus();

    await user.click(menuButton(3));
    await user.click(screen.getByRole('menuitem', { name: actions.unpublish }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: lifecycle.unpublishDialog.confirm,
      }),
    );
    expect(await screen.findByText(actions.unpublished('Post 3'))).toBeInTheDocument();
    expect(api.callsTo(UNPUBLISH_KEY(3))).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(menuButton(3)).toHaveFocus();
  });

  it('deletes only after a confirm that names the document, then focuses the next row button', async () => {
    const user = userEvent.setup();
    let remaining = STATES;
    const { api } = await openList({
      [LIST_KEY]: () => ({ status: 200, data: page(remaining) }),
      [DELETE_KEY(1)]: () => {
        remaining = STATES.slice(1);
        return { status: 204 };
      },
    });
    await user.click(menuButton(1));
    await user.click(screen.getByRole('menuitem', { name: actions.delete }));
    const dialog = await screen.findByRole('dialog', {
      name: actions.deleteDialog.title('Post 1'),
    });
    expect(api.callsTo(DELETE_KEY(1))).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: actions.deleteDialog.confirm }));
    expect(await screen.findByText(actions.deleted('Post 1'))).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Post 1' })).toBeNull());
    await waitFor(() => expect(menuButton(2)).toHaveFocus());
  });

  it('focuses the table after deleting the last row of the page', async () => {
    const user = userEvent.setup();
    let remaining = STATES;
    await openList({
      [LIST_KEY]: () => ({ status: 200, data: page(remaining) }),
      [DELETE_KEY(3)]: () => {
        remaining = STATES.slice(0, 2);
        return { status: 204 };
      },
    });
    await user.click(menuButton(3));
    await user.click(screen.getByRole('menuitem', { name: actions.delete }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: actions.deleteDialog.confirm,
      }),
    );
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Post 3' })).toBeNull());
    await waitFor(() =>
      expect(screen.getByRole('table').parentElement?.parentElement).toHaveFocus(),
    );
  });

  it('runs each item from the keyboard alone', async () => {
    const user = userEvent.setup();
    const { api } = await openList({
      [PUBLISH_KEY(1)]: () => ({ status: 200, data: { documentId: 'doc_1', version: 1 } }),
    });
    menuButton(1).focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    await user.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(api.callsTo(PUBLISH_KEY(1))).toHaveLength(1));
    await waitFor(() => expect(menuButton(1)).toHaveFocus());

    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    await user.keyboard('{End}{Enter}');
    const dialog = await screen.findByRole('dialog', {
      name: actions.deleteDialog.title('Post 1'),
    });
    await user.keyboard('{Escape}');
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await waitFor(() => expect(menuButton(1)).toHaveFocus());
  });
});

import { contentListPath } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import { LIST_FILTER_DEBOUNCE_MS } from '@features/content/Content.constants';
import {
  bulk,
  CONTENT_TYPES,
  copy,
  DOCUMENTS,
  field,
  LIST_KEY,
  open,
  page,
  POST_TYPE,
  row,
  rows5,
  SLUG,
  typeHandler,
} from '@test/CollectionListPage.fixture';
import type { FakeHandler } from '@test/FakeApi.fixture';
import {
  createTestServices,
  renderApp,
  reviewerPassHandlers,
  startReviewerSession,
} from '@test/RenderApp.fixture';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const SINGLE_KEY = `GET ${DOCUMENTS.SINGLE.BY_SLUG(SLUG)}`;

describe('CollectionListPage: list', () => {
  it('lists drafts with columns, links and paging info', async () => {
    const { api } = await open({
      [LIST_KEY]: () => ({ status: 200, data: page(rows5, 1, 45) }),
    });
    expect(await screen.findByRole('link', { name: 'Post 1' })).toHaveAttribute(
      'href',
      '/content/post/doc_1',
    );
    expect(screen.getAllByText('Yes')).toHaveLength(2);
    expect(screen.getByText('1–5 of 45')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Blog Post' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Blog Post documents' })).toBeInTheDocument();
    const call = api.callsTo(LIST_KEY)[0];
    expect(call?.params).toEqual({ pageSize: 10, status: 'draft' });
  });

  it('shows a Status column with one badge per publish state, sortable', async () => {
    await open({
      [LIST_KEY]: () => ({
        status: 200,
        data: page([
          row(1, { publishState: 'draft' }),
          row(2, { publishState: 'modified' }),
          row(3, { publishState: 'published' }),
        ]),
      }),
    });
    await screen.findByRole('link', { name: 'Post 1' });
    expect(screen.getByRole('columnheader', { name: copy.columns.status })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.columns.status })).toBeInTheDocument();
    expect(screen.getByText(EN_TEXT.content.publishState.draft)).toBeInTheDocument();
    expect(screen.getByText(EN_TEXT.content.publishState.modified)).toBeInTheDocument();
    expect(screen.getByText(EN_TEXT.content.publishState.published)).toBeInTheDocument();
  });

  it('puts the ID column first, before the name column', async () => {
    await open({
      [LIST_KEY]: () => ({
        status: 200,
        data: page([row(7), { documentId: 'doc_8', version: 8, values: { title: 'Post 8' } }]),
      }),
    });
    await screen.findByRole('link', { name: 'Post 7' });
    const headers = screen.getAllByRole('columnheader').map((header) => header.textContent);
    expect(headers.indexOf(copy.columns.id)).toBeLessThan(headers.indexOf('title'));
    const rowOf7 = screen.getByRole('link', { name: 'Post 7' }).closest('tr');
    const rowOf8 = screen.getByRole('link', { name: 'Post 8' }).closest('tr');
    expect(within(rowOf7 as HTMLElement).getAllByRole('cell')[1]).toHaveTextContent('7');
    expect(within(rowOf8 as HTMLElement).getAllByRole('cell')[1]).toHaveTextContent(
      copy.emptyValue,
    );
  });

  it('sorts by ID and by Status, sending the key', async () => {
    const user = userEvent.setup();
    const { api } = await open({
      [LIST_KEY]: () => ({ status: 200, data: page([row(1, { publishState: 'draft' })]) }),
    });
    await screen.findByRole('link', { name: 'Post 1' });
    await user.click(screen.getByRole('button', { name: copy.columns.id }));
    await waitFor(() => {
      expect(api.callsTo(LIST_KEY).at(-1)?.params).toMatchObject({ sort: 'id' });
    });
    await user.click(screen.getByRole('button', { name: copy.columns.status }));
    await user.click(screen.getByRole('button', { name: copy.columns.status }));
    await waitFor(() => {
      expect(api.callsTo(LIST_KEY).at(-1)?.params).toMatchObject({ sort: '-publishState' });
    });
  });

  it('has no Status column when the items carry no publish state', async () => {
    await open({ [LIST_KEY]: () => ({ status: 200, data: page(rows5) }) });
    await screen.findByRole('link', { name: 'Post 1' });
    expect(screen.queryByRole('columnheader', { name: copy.columns.status })).toBeNull();
  });

  it('has no Status column for a type without draft and publish', async () => {
    await open({
      [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: typeHandler({ ...POST_TYPE, draftAndPublish: false }),
      [LIST_KEY]: () => ({ status: 200, data: page([row(1, { publishState: 'published' })]) }),
    });
    await screen.findByRole('link', { name: 'Post 1' });
    expect(screen.queryByRole('columnheader', { name: copy.columns.status })).toBeNull();
  });

  it('sorts by a column and goes back to the first page', async () => {
    const user = userEvent.setup();
    const { api } = await open({
      [LIST_KEY]: () => ({ status: 200, data: page(rows5, 1, 45) }),
    });
    await screen.findByRole('link', { name: 'Post 1' });
    await user.click(screen.getByRole('button', { name: 'title' }));
    await waitFor(() => {
      expect(api.callsTo(LIST_KEY).at(-1)?.params).toEqual({
        pageSize: 10,
        sort: 'title',
        status: 'draft',
      });
    });
    await user.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    await waitFor(() => {
      expect(api.callsTo(LIST_KEY).at(-1)?.params).toMatchObject({
        sort: 'title',
        page: 2,
      });
    });
  });

  it('sends the chosen rows per page and goes back to page 1', async () => {
    const user = userEvent.setup();
    const { api } = await open({
      [LIST_KEY]: () => ({ status: 200, data: page(rows5, 1, 45) }),
    });
    await screen.findByRole('link', { name: 'Post 1' });
    await user.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    await user.selectOptions(screen.getByLabelText(EN_TEXT.common.pagination.rowsPerPage), '50');
    await waitFor(() => {
      expect(api.callsTo(LIST_KEY).at(-1)?.params).toEqual({ pageSize: 50, status: 'draft' });
    });
  });

  it('shows the empty state with the first action', async () => {
    await open({ [LIST_KEY]: () => ({ status: 200, data: page([]) }) });
    expect(await screen.findByText(copy.empty)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: copy.newDocument })).toHaveAttribute(
      'href',
      '/content/post/new',
    );
  });

  it('shows a retry when the list fails', async () => {
    await open({ [LIST_KEY]: () => ({ status: 500 }) });
    expect(await screen.findByText(copy.loadFailed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: EN_TEXT.access.errors.retry })).toBeInTheDocument();
  });

  it('opens the one document of a single type with one request and no list', async () => {
    const { api } = await open({
      [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: typeHandler({
        ...POST_TYPE,
        kind: 'single',
      }),
      [SINGLE_KEY]: () => ({
        status: 200,
        data: { data: { ...row(1), components: {}, _maskedFields: [] } },
      }),
    });
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: EN_TEXT.content.collection.title('Blog Post') }),
      ).toBeInTheDocument(),
    );
    expect(api.callsTo(SINGLE_KEY)).toHaveLength(1);
    expect(api.callsTo(SINGLE_KEY)[0]?.params).toEqual({ status: 'draft' });
    expect(api.callsTo(LIST_KEY)).toHaveLength(0);
  });

  it('opens the create form of a single type without a document', async () => {
    const { api } = await open({
      [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: typeHandler({
        ...POST_TYPE,
        kind: 'single',
      }),
      [SINGLE_KEY]: () => ({ status: 200, data: { data: null } }),
    });
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: EN_TEXT.content.collection.title('Blog Post') }),
      ).toBeInTheDocument(),
    );
    expect(api.callsTo(LIST_KEY)).toHaveLength(0);
  });

  it('hides selection and bulk actions from a read-only role', async () => {
    await open(
      { [LIST_KEY]: () => ({ status: 200, data: page(rows5) }) },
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
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: bulk.import })).not.toBeInTheDocument();
  });
});

describe('CollectionListPage: filters', () => {
  const filters = copy.filters;
  const hasConditions = (call: { params?: unknown }) => {
    const params = call.params;
    return (
      typeof params === 'object' &&
      params !== null &&
      Object.keys(params).some((key) => key.startsWith('where['))
    );
  };
  const FILTERABLE_TYPE = {
    ...POST_TYPE,
    fields: [
      { ...field('title', 'string'), conditionKind: 'string' },
      ...POST_TYPE.fields.slice(1),
    ],
  };

  async function openFilterable(handlers: Record<string, FakeHandler>) {
    const opened = await open({
      [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: typeHandler(FILTERABLE_TYPE),
      ...handlers,
    });
    await screen.findByRole('link', { name: 'Post 1' });
    return opened;
  }

  it('shows the Filters bar above the table with no row to begin with', async () => {
    await openFilterable({ [LIST_KEY]: () => ({ status: 200, data: page(rows5) }) });
    expect(screen.getByRole('button', { name: filters.add })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: filters.rowLabel(1) })).toBeNull();
  });

  describe('typed value timing', () => {
    const titleRequests = (api: { callsTo: (key: string) => { params?: unknown }[] }) =>
      api
        .callsTo(LIST_KEY)
        .map((call) => call.params as Record<string, unknown> | undefined)
        .filter((params) => params !== undefined && 'where[0][title][contains]' in params);

    async function typeTitleFilter(typed: (input: HTMLElement) => Promise<void>) {
      const opened = await openFilterable({
        [LIST_KEY]: () => ({ status: 200, data: page(rows5, 1, 45) }),
      });
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: filters.add }));
      const rowGroup = screen.getByRole('group', { name: filters.rowLabel(1) });
      await user.selectOptions(within(rowGroup).getByRole('combobox', { name: /Column/ }), 'title');
      const input = within(rowGroup).getByRole('textbox', { name: /Value/ });
      vi.useFakeTimers();
      // Testing Library only waits through fake timers when a `jest` global can advance them.
      vi.stubGlobal('jest', { advanceTimersByTime: vi.advanceTimersByTime });
      try {
        await typed(input);
      } finally {
        vi.unstubAllGlobals();
        vi.useRealTimers();
      }
      return opened;
    }

    const fakeUser = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const passDebounce = () => act(() => vi.advanceTimersByTimeAsync(LIST_FILTER_DEBOUNCE_MS));

    it('applies a typed value once, as an ordered condition, and goes to page 1', async () => {
      const { api } = await typeTitleFilter(async (input) => {
        await fakeUser().type(input, 'abc');
        await passDebounce();
      });
      await waitFor(() => {
        expect(titleRequests(api)).toHaveLength(1);
      });
      expect(titleRequests(api)[0]).toMatchObject({ 'where[0][title][contains]': 'abc' });
      expect(api.callsTo(LIST_KEY).at(-1)?.params).not.toHaveProperty('page', 2);
    });

    it('sends a part value too when the typing pauses longer than the debounce', async () => {
      const { api } = await typeTitleFilter(async (input) => {
        const user = fakeUser();
        await user.type(input, 'ab');
        await passDebounce();
        await user.type(input, 'c');
        await passDebounce();
      });
      await waitFor(() => {
        expect(titleRequests(api)).toHaveLength(2);
      });
      expect(titleRequests(api).map((params) => params?.['where[0][title][contains]'])).toEqual([
        'ab',
        'abc',
      ]);
    });
  });

  it('shows "No documents match these filters" with a Clear action instead of the empty state', async () => {
    const user = userEvent.setup();
    let isFiltered = false;
    await openFilterable({
      [LIST_KEY]: (call) => {
        isFiltered = hasConditions(call);
        return { status: 200, data: page(isFiltered ? [] : rows5) };
      },
    });
    await user.click(screen.getByRole('button', { name: filters.add }));
    const rowGroup = screen.getByRole('group', { name: filters.rowLabel(1) });
    await user.type(within(rowGroup).getByRole('spinbutton'), '999');
    expect(await screen.findByText(filters.noMatch)).toBeInTheDocument();
    expect(screen.queryByText(copy.empty)).toBeNull();
    const clearButtons = screen.getAllByRole('button', { name: filters.clear });
    await user.click(clearButtons[clearButtons.length - 1] as HTMLElement);
    expect(await screen.findByRole('link', { name: 'Post 1' })).toBeInTheDocument();
    expect(screen.queryByText(filters.noMatch)).toBeNull();
  });

  it('shows the refusal under the bar and keeps the last good rows', async () => {
    const user = userEvent.setup();
    await openFilterable({
      [LIST_KEY]: (call) =>
        hasConditions(call)
          ? { status: 400, data: { message: 'Filter on this field is not allowed.' } }
          : { status: 200, data: page(rows5) },
    });
    await user.click(screen.getByRole('button', { name: filters.add }));
    const rowGroup = screen.getByRole('group', { name: filters.rowLabel(1) });
    await user.type(within(rowGroup).getByRole('spinbutton'), '5');
    expect(await screen.findByText('Filter on this field is not allowed.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Post 1' })).toBeInTheDocument();
  });
});

describe('CollectionListPage: reviewer', () => {
  function openAsReviewer(handlers: Record<string, FakeHandler>, route = contentListPath(SLUG)) {
    const { api, services } = createTestServices({
      ...reviewerPassHandlers([SLUG]),
      [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: typeHandler(),
      ...handlers,
    });
    startReviewerSession(services, [SLUG]);
    renderApp(services, route);
    return { api };
  }

  it('lists published rows with no create, import, selection or status column', async () => {
    const { api } = openAsReviewer({
      [LIST_KEY]: () => ({ status: 200, data: page(rows5) }),
    });
    expect(await screen.findByRole('link', { name: 'Post 1' })).toBeInTheDocument();
    expect(api.callsTo(LIST_KEY)[0]?.params).toEqual({ pageSize: 10, status: 'published' });
    expect(screen.getByText(copy.descriptionReadOnly)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: copy.newDocument })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: bulk.import })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: copy.columns.id })).toBeInTheDocument();
  });

  it('offers no Status filter, which the API refuses to who reads published copies (CE-21)', async () => {
    openAsReviewer({ [LIST_KEY]: () => ({ status: 200, data: page(rows5) }) });
    await screen.findByRole('link', { name: 'Post 1' });
    await userEvent.click(screen.getByRole('button', { name: copy.filters.add }));
    const column = screen.getByRole('combobox', { name: /Column/ });
    expect(
      within(column).queryByRole('option', { name: copy.columns.status }),
    ).not.toBeInTheDocument();
  });

  it('shows no row actions button and no Actions column', async () => {
    openAsReviewer({ [LIST_KEY]: () => ({ status: 200, data: page(rows5) }) });
    await screen.findByRole('link', { name: 'Post 1' });
    expect(screen.queryByRole('button', { name: /Row actions for/ })).toBeNull();
    expect(screen.queryByRole('columnheader', { name: copy.rowActions.header })).toBeNull();
  });

  it('offers rows per page only up to the reviewer cap', async () => {
    openAsReviewer({ [LIST_KEY]: () => ({ status: 200, data: page(rows5) }) });
    await screen.findByRole('link', { name: 'Post 1' });
    const options = within(screen.getByLabelText(EN_TEXT.common.pagination.rowsPerPage))
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(options).toEqual(['10', '20', '50']);
  });

  it('says nothing is published when the list is empty', async () => {
    openAsReviewer({ [LIST_KEY]: () => ({ status: 200, data: page([]) }) });
    expect(await screen.findByText(copy.nothingPublished)).toBeInTheDocument();
  });

  it('opens the published document of a single type, or says nothing is published', async () => {
    const single = { ...POST_TYPE, kind: 'single' as const };
    const { api } = openAsReviewer({
      [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: typeHandler(single),
      [SINGLE_KEY]: () => ({ status: 200, data: { data: null } }),
    });
    expect(await screen.findByText(copy.nothingPublished)).toBeInTheDocument();
    expect(api.callsTo(SINGLE_KEY)[0]?.params).toBeUndefined();
    expect(api.callsTo(LIST_KEY)).toHaveLength(0);
  });
});

describe('CollectionListPage: row actions', () => {
  const rowMenu = (n: number) =>
    screen.getByRole('button', { name: copy.rowActions.menuLabel(`Post ${n}`) });

  it('keeps the selection after a row action', async () => {
    const user = userEvent.setup();
    await open({
      [LIST_KEY]: () => ({
        status: 200,
        data: page(rows5.map((r) => row(r.id, { publishState: 'draft' }))),
      }),
      [`POST ${DOCUMENTS.COLLECTION.PUBLISH(SLUG, 'doc_2')}`]: () => ({
        status: 200,
        data: { documentId: 'doc_2', version: 2 },
      }),
    });
    await screen.findByRole('link', { name: 'Post 1' });
    await user.click(screen.getByRole('checkbox', { name: 'Select Post 1' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Post 3' }));
    await user.click(rowMenu(2));
    await user.click(screen.getByRole('menuitem', { name: copy.rowActions.publish }));
    await screen.findByText(copy.rowActions.published('Post 2'));
    expect(screen.getByRole('checkbox', { name: 'Select Post 1' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Select Post 3' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Select Post 2' })).not.toBeChecked();
  });

  it('goes to the page before when a delete empties the last page', async () => {
    const user = userEvent.setup();
    let isDeleted = false;
    const { api } = await open({
      [LIST_KEY]: (config) => {
        const requested = Number((config.params as { page?: number } | undefined)?.page ?? 1);
        if (requested === 2) {
          return {
            status: 200,
            data: isDeleted
              ? { data: [], meta: { page: 2, pageSize: 20, total: 20 } }
              : page([row(21)], 2, 21),
          };
        }
        return { status: 200, data: page(rows5, 1, isDeleted ? 20 : 21) };
      },
      [`DELETE ${DOCUMENTS.COLLECTION.BY_ID(SLUG, 'doc_21')}`]: () => {
        isDeleted = true;
        return { status: 204 };
      },
    });
    await screen.findByRole('link', { name: 'Post 1' });
    await user.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    await screen.findByRole('link', { name: 'Post 21' });
    await user.click(rowMenu(21));
    await user.click(screen.getByRole('menuitem', { name: copy.rowActions.delete }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: copy.rowActions.deleteDialog.confirm,
      }),
    );
    expect(await screen.findByRole('link', { name: 'Post 1' })).toBeInTheDocument();
    expect(api.callsTo(LIST_KEY).at(-1)?.params).not.toHaveProperty('page');
  });
});

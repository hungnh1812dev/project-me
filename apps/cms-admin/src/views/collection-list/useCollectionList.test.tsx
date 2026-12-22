import { useEffect, useState } from 'react';
import type { ContentType } from '@features/content-types';
import { LIST_FILTER_DEBOUNCE_MS, MAX_LIST_FILTERS } from '@features/content/Content.constants';
import {
  CONTENT_TYPES,
  field,
  LIST_KEY,
  ME,
  page,
  POST_TYPE,
  REFRESH,
  ROLES,
  row,
  rows5,
  SLUG,
  typeHandler,
} from '@test/CollectionListPage.fixture';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { createTestServices, renderInApp, TEST_USER } from '@test/RenderApp.fixture';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useCollectionList } from './useCollectionList';

const FILTERABLE_TYPE: ContentType = {
  ...POST_TYPE,
  fields: [{ ...field('title', 'string'), conditionKind: 'string' }, ...POST_TYPE.fields.slice(1)],
};

type ListState = ReturnType<typeof useCollectionList>;

async function mount(listHandler: FakeHandler, readyText = '5 rows') {
  let current: ListState | undefined;
  let openCollection: (slug: string) => void = () => undefined;
  function Probe() {
    const [slug, setSlug] = useState(SLUG);
    const state = useCollectionList(slug);
    useEffect(() => {
      current = state;
    }, [state]);
    useEffect(() => {
      openCollection = setSlug;
    }, []);
    return <p>{state.rows.length} rows</p>;
  }
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: TEST_USER }),
    [`GET ${ROLES.LIST}`]: () => ({ status: 200, data: { data: [] } }),
    [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: typeHandler(FILTERABLE_TYPE),
    [LIST_KEY]: listHandler,
  });
  await services.session.restore();
  renderInApp(services, <Probe />);
  await screen.findByText(readyText);
  return {
    api,
    openCollection: (slug: string) => act(() => openCollection(slug)),
    list: () => {
      if (current === undefined) throw new Error('The probe did not render');
      return current;
    },
  };
}

const lastParams = (api: Awaited<ReturnType<typeof mount>>['api']): unknown =>
  api.callsTo(LIST_KEY).at(-1)?.params as unknown;

describe('useCollectionList: filters', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('lists the filter columns of the type and starts with no rows', async () => {
    const { list } = await mount(() => ({ status: 200, data: page(rows5) }));
    expect(list().filterColumns.map((column) => column.key)).toEqual([
      'id',
      'title',
      'publishState',
      'updatedAt',
    ]);
    expect(list().filterRows).toEqual([]);
    expect(list().hasAppliedFilters).toBe(false);
  });

  it('applies one request after typing pauses, and none for an empty row', async () => {
    const { api, list } = await mount(() => ({ status: 200, data: page(rows5) }));
    act(() => list().addFilter());
    const [added] = list().filterRows;
    expect(api.callsTo(LIST_KEY)).toHaveLength(1);
    act(() => list().changeFilter(added?.id ?? '', { columnKey: 'title' }));
    for (const typed of ['p', 'po', 'pos']) {
      act(() => list().changeFilter(added?.id ?? '', { values: [typed] }));
      act(() => {
        vi.advanceTimersByTime(LIST_FILTER_DEBOUNCE_MS - 50);
      });
    }
    expect(api.callsTo(LIST_KEY)).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(LIST_FILTER_DEBOUNCE_MS);
    });
    await waitFor(() => expect(api.callsTo(LIST_KEY)).toHaveLength(2));
    expect(lastParams(api)).toMatchObject({ 'where[0][title][contains]': 'pos' });
    expect(list().hasAppliedFilters).toBe(true);
  });

  it('applies a method or connector change at once, back on page 1, clearing the selection', async () => {
    const { api, list } = await mount(() => ({ status: 200, data: page(rows5, 1, 100) }));
    act(() => list().addFilter());
    act(() => list().addFilter());
    const [first, second] = list().filterRows;
    act(() => list().changeFilter(first?.id ?? '', { columnKey: 'id' }));
    act(() => list().changeFilter(first?.id ?? '', { values: ['3'] }));
    act(() => {
      vi.advanceTimersByTime(LIST_FILTER_DEBOUNCE_MS);
    });
    await waitFor(() => expect(lastParams(api)).toMatchObject({ 'where[0][id][eq]': '3' }));

    act(() => list().changePage(3));
    act(() => list().setSelected(new Set(['doc_1'])));
    await waitFor(() => expect(lastParams(api)).toMatchObject({ page: 3 }));

    act(() => list().changeFilter(second?.id ?? '', { columnKey: 'id' }));
    act(() => list().changeFilter(second?.id ?? '', { values: ['9'] }));
    act(() => list().changeFilter(second?.id ?? '', { join: 'or' }));
    act(() => {
      vi.advanceTimersByTime(LIST_FILTER_DEBOUNCE_MS);
    });
    await waitFor(() =>
      expect(lastParams(api)).toMatchObject({
        'where[1][id][eq]': '9',
        'join[1]': 'or',
      }),
    );
    expect(list().page).toBe(1);
    expect(list().selected.size).toBe(0);
  });

  it('keeps sort and page size when a filter is applied', async () => {
    const { api, list } = await mount(() => ({ status: 200, data: page(rows5) }));
    act(() => list().changeSort({ key: 'title', direction: 'asc' }));
    act(() => list().changePageSize(50));
    act(() => list().addFilter());
    act(() => list().changeFilter(list().filterRows[0]?.id ?? '', { columnKey: 'publishState' }));
    act(() => list().changeFilter(list().filterRows[0]?.id ?? '', { values: ['draft'] }));
    await waitFor(() =>
      expect(lastParams(api)).toMatchObject({
        sort: 'title',
        pageSize: 50,
        'where[0][publishState][eq]': 'draft',
      }),
    );
    expect(list().page).toBe(1);
  });

  it('stays on the page when a change does not alter what is sent', async () => {
    const { api, list } = await mount(() => ({ status: 200, data: page(rows5, 1, 100) }));
    act(() => list().changePage(2));
    await waitFor(() => expect(lastParams(api)).toMatchObject({ page: 2 }));
    act(() => list().addFilter());
    expect(list().page).toBe(2);
    act(() => list().clearFilters());
    expect(list().page).toBe(2);
  });

  it('stops adding rows at the limit and removes or clears rows at once', async () => {
    const { api, list } = await mount(() => ({ status: 200, data: page(rows5) }));
    for (let index = 0; index < MAX_LIST_FILTERS + 2; index += 1) act(() => list().addFilter());
    expect(list().filterRows).toHaveLength(MAX_LIST_FILTERS);
    expect(list().canAddFilter).toBe(false);
    act(() => list().removeFilter(list().filterRows[0]?.id ?? ''));
    expect(list().filterRows).toHaveLength(MAX_LIST_FILTERS - 1);
    expect(list().canAddFilter).toBe(true);
    act(() => list().changeFilter(list().filterRows[0]?.id ?? '', { values: ['7'] }));
    act(() => list().changeFilter(list().filterRows[0]?.id ?? '', { columnKey: 'id' }));
    act(() => list().changeFilter(list().filterRows[0]?.id ?? '', { values: ['7'] }));
    act(() => {
      vi.advanceTimersByTime(LIST_FILTER_DEBOUNCE_MS);
    });
    await waitFor(() => expect(lastParams(api)).toMatchObject({ 'where[0][id][eq]': '7' }));
    act(() => list().clearFilters());
    expect(list().filterRows).toEqual([]);
    await waitFor(() => expect(lastParams(api)).not.toHaveProperty('where[0][id][eq]'));
  });

  it('keeps the last good rows and the message when the API refuses the filter with 400', async () => {
    let refuse = false;
    const { list } = await mount(() =>
      refuse
        ? {
            status: 400,
            data: { errorCode: 'FIELD_NOT_READABLE', message: 'You cannot filter on this field.' },
          }
        : { status: 200, data: page([row(1), row(2), row(3), row(4), row(5)]) },
    );
    act(() => list().addFilter());
    refuse = true;
    act(() => list().changeFilter(list().filterRows[0]?.id ?? '', { columnKey: 'publishState' }));
    act(() => list().changeFilter(list().filterRows[0]?.id ?? '', { values: ['draft'] }));
    await waitFor(() => expect(list().filterRefusal).toBe('You cannot filter on this field.'));
    expect(list().rows).toHaveLength(5);

    refuse = false;
    act(() => list().clearFilters());
    await waitFor(() => expect(list().filterRefusal).toBeNull());
  });

  it.each([
    ['an array message', { message: ['bad'] }],
    ['an html body', '<html>Bad Request</html>'],
  ])(
    'shows a load error, not a filter refusal, for a 400 with %s while a filter is applied',
    async (_n, data) => {
      let refuse = false;
      const { list } = await mount(() =>
        refuse ? { status: 400, data } : { status: 200, data: page(rows5) },
      );
      act(() => list().addFilter());
      refuse = true;
      act(() => list().changeFilter(list().filterRows[0]?.id ?? '', { columnKey: 'publishState' }));
      act(() => list().changeFilter(list().filterRows[0]?.id ?? '', { values: ['draft'] }));
      await waitFor(() => expect(list().hasAppliedFilters).toBe(true));
      await waitFor(() => expect(list().documents.isError).toBe(true));
      expect(list().filterRefusal).toBeNull();
    },
  );

  it('shows a load error for a 400 with no filter applied', async () => {
    const { list } = await mount(() => ({ status: 400, data: { message: 'Bad page.' } }), '0 rows');
    await waitFor(() => expect(list().documents.isError).toBe(true));
    expect(list().filterRefusal).toBeNull();
  });

  it('drops the filters when another collection opens', async () => {
    const { list, openCollection } = await mount(() => ({ status: 200, data: page(rows5) }));
    act(() => list().addFilter());
    expect(list().filterRows).toHaveLength(1);
    openCollection('other');
    expect(list().filterRows).toEqual([]);
    expect(list().hasAppliedFilters).toBe(false);
  });
});

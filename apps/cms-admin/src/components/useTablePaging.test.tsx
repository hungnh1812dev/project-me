import type { PageMeta } from '@lib/Api.client';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useTablePaging } from './useTablePaging';

type Props = { meta: PageMeta | undefined; max?: number };

function setup(defaultPageSize: number, props: Props) {
  return renderHook(({ meta, max }: Props) => useTablePaging(defaultPageSize, meta, max), {
    initialProps: props,
  });
}

describe('useTablePaging', () => {
  it('starts on page 1 with the default size', () => {
    const { result } = setup(20, { meta: undefined });
    expect(result.current.page).toBe(1);
    expect(result.current.pageSize).toBe(20);
    expect(result.current.sizes).toEqual([10, 20, 50, 100]);
  });

  it('goes back to page 1 when the size changes', () => {
    const { result } = setup(10, { meta: { page: 5, pageSize: 10, total: 95 } });
    act(() => result.current.setPage(5));
    expect(result.current.page).toBe(5);
    act(() => result.current.setPageSize(100));
    expect(result.current).toMatchObject({ page: 1, pageSize: 100 });
  });

  it('clamps the page when it passes the last page', () => {
    const { result, rerender } = setup(10, { meta: { page: 3, pageSize: 10, total: 25 } });
    act(() => result.current.setPage(3));
    act(() => rerender({ meta: { page: 3, pageSize: 10, total: 11 } }));
    expect(result.current.page).toBe(2);
  });

  it('cuts the sizes at the cap and keeps the default size', () => {
    expect(setup(10, { meta: undefined, max: 50 }).result.current.sizes).toEqual([10, 20, 50]);
    expect(setup(25, { meta: undefined, max: 20 }).result.current.sizes).toEqual([10, 20, 25]);
  });
});

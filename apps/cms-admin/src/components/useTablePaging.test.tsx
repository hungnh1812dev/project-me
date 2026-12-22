import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useTablePaging } from './useTablePaging';

function setup(defaultPageSize: number, max?: number) {
  return renderHook(() => useTablePaging(defaultPageSize, max));
}

describe('useTablePaging', () => {
  it('starts on page 1 with the default size', () => {
    const { result } = setup(20);
    expect(result.current.page).toBe(1);
    expect(result.current.pageSize).toBe(20);
    expect(result.current.sizes).toEqual([10, 20, 50, 100]);
  });

  it('goes back to page 1 when the size changes', () => {
    const { result } = setup(10);
    act(() => result.current.setPage(5));
    expect(result.current.page).toBe(5);
    act(() => result.current.setPageSize(100));
    expect(result.current).toMatchObject({ page: 1, pageSize: 100 });
  });

  it('cuts the sizes at the cap and keeps the default size', () => {
    expect(setup(10, 50).result.current.sizes).toEqual([10, 20, 50]);
    expect(setup(25, 20).result.current.sizes).toEqual([10, 20, 25]);
  });
});

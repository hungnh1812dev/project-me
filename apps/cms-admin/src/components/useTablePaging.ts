import { useState } from 'react';
import type { PageMeta } from '@lib/Api.client';

import { TABLE_PAGE_SIZES } from './Pagination';
import { useClampedPage } from './useClampedPage';

/**
 * Page and page size of a list table. Choosing a size goes back to page 1;
 * the page is clamped to the last page; `sizes` stop at the API's cap.
 */
export function useTablePaging(
  defaultPageSize: number,
  meta: PageMeta | undefined,
  maxPageSize: number = Number.POSITIVE_INFINITY,
) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(defaultPageSize);
  useClampedPage(page, setPage, meta);
  const setPageSize = (next: number) => {
    setPageSizeState(next);
    setPage(1);
  };
  const sizes = [
    ...new Set([...TABLE_PAGE_SIZES.filter((size) => size <= maxPageSize), defaultPageSize]),
  ].sort((a, b) => a - b);
  return { page, pageSize, setPage, setPageSize, sizes };
}

import { useState } from 'react';

import { TABLE_PAGE_SIZES } from './Pagination';

/**
 * Page and page size of a list table. Choosing a size goes back to page 1;
 * `sizes` stop at the API's cap. The query needs `page` and `pageSize` before
 * its `meta` exists, so the page keeps the page in range with
 * `useClampedPage(page, setPage, meta)` after the query.
 */
export function useTablePaging(
  defaultPageSize: number,
  maxPageSize: number = Number.POSITIVE_INFINITY,
) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSizeState] = useState(defaultPageSize);
  const setPageSize = (next: number) => {
    setPageSizeState(next);
    setPage(1);
  };
  const sizes = [
    ...new Set([...TABLE_PAGE_SIZES.filter((size) => size <= maxPageSize), defaultPageSize]),
  ].sort((a, b) => a - b);
  return { page, pageSize, setPage, setPageSize, sizes };
}

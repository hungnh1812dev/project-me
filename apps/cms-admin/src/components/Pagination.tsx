import { TablePagination } from '@abyss/form-commons';
import { COMMON_TEXT } from '@config/locales';
import type { PageMeta } from '@lib/Api.client';

/** Rows-per-page choices of every admin list table (ADM-16). */
export const TABLE_PAGE_SIZES: readonly number[] = [10, 20, 50, 100];

export interface PaginationCopy {
  label: string;
}

/** The kit `TablePagination`, driven by the API's `meta`; shared texts come from `common.pagination`. */
export function Pagination({
  meta,
  count,
  onPage,
  copy,
  sizes,
  onPageSize,
}: {
  meta: PageMeta;
  /** Rows on the current page. */
  count: number;
  onPage: (page: number) => void;
  copy: PaginationCopy;
  /** With `onPageSize`, shows the rows-per-page select. */
  sizes?: readonly number[];
  onPageSize?: (pageSize: number) => void;
}) {
  const text = COMMON_TEXT.common.pagination;
  return (
    <TablePagination
      page={meta.page}
      pageSize={meta.pageSize}
      total={meta.total}
      count={count}
      onPageChange={onPage}
      pageSizeOptions={sizes}
      onPageSizeChange={onPageSize}
      labels={{
        nav: copy.label,
        previous: text.previous,
        next: text.next,
        range: text.range,
        rowsPerPage: text.rowsPerPage,
        pageSelect: { label: text.page, of: text.pageOf },
      }}
    />
  );
}

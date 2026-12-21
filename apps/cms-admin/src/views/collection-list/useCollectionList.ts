import { useMemo, useState } from 'react';
import type { SheetSort } from '@abyss/form-commons';
import { useClampedPage } from '@components/useClampedPage';
import { useTablePaging } from '@components/useTablePaging';
import { useCallerAccess } from '@features/access';
import { useContentTypeQuery, useDocumentListQuery } from '@features/content/api/Content.queries';
import {
  COLLECTION_KIND,
  CONTENT_LIST_PAGE_SIZE,
  CONTENT_REVIEWER_PAGE_SIZE_MAX,
  LIST_UPDATED_KEY,
} from '@features/content/Content.constants';

import { listValueFieldsOf } from './Collection.columns';

const DEFAULT_SORT: SheetSort = { key: LIST_UPDATED_KEY, direction: 'desc' };

/** The content type, one page of its drafts, and the page / sort / selection state around them. */
export function useCollectionList(slug: string) {
  const { isReadOnly } = useCallerAccess();
  const { page, pageSize, setPage, setPageSize, sizes } = useTablePaging(
    CONTENT_LIST_PAGE_SIZE,
    isReadOnly ? CONTENT_REVIEWER_PAGE_SIZE_MAX : undefined,
  );
  const [sort, setSort] = useState<SheetSort>(DEFAULT_SORT);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const type = useContentTypeQuery(slug);
  const draftAndPublish = type.data?.draftAndPublish ?? false;
  const isCollection = type.data?.kind === COLLECTION_KIND;
  const sortParam = `${sort.direction === 'desc' ? '-' : ''}${sort.key}`;
  const documents = useDocumentListQuery(
    slug,
    page,
    pageSize,
    sortParam,
    draftAndPublish,
    type.isSuccess && isCollection,
  );

  const valueFields = useMemo(() => listValueFieldsOf(type.data?.fields ?? []), [type.data]);
  const rows = documents.data?.data ?? [];
  const meta = documents.data?.meta;
  useClampedPage(page, setPage, meta);

  const clearSelection = () => setSelected(new Set());

  return {
    type,
    draftAndPublish,
    isCollection,
    documents,
    valueFields,
    rows,
    meta,
    page,
    pageSize,
    pageSizes: sizes,
    sort,
    selected,
    selectedRows: rows.filter((row) => selected.has(row.documentId)),
    setSelected,
    clearSelection,
    changePage: (next: number) => {
      clearSelection();
      setPage(next);
    },
    changePageSize: (next: number) => {
      clearSelection();
      setPageSize(next);
    },
    changeSort: (next: SheetSort) => {
      clearSelection();
      setPage(1);
      setSort(next);
    },
    showFirstPageByUpdated: () => {
      setPage(1);
      setSort(DEFAULT_SORT);
    },
  };
}

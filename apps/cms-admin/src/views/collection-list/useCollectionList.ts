import { useEffect, useMemo, useRef, useState } from 'react';
import type { SheetSort } from '@abyss/form-commons';
import { useClampedPage } from '@components/useClampedPage';
import { useTablePaging } from '@components/useTablePaging';
import { HTTP_STATUS } from '@config/Http.constants';
import { useCallerAccess } from '@features/access';
import type { DocumentList } from '@features/content/api/Content.api';
import {
  useContentTypeQuery,
  useDocumentListQuery,
  useDocumentReadMode,
} from '@features/content/api/Content.queries';
import {
  COLLECTION_KIND,
  CONTENT_LIST_PAGE_SIZE,
  CONTENT_REVIEWER_PAGE_SIZE_MAX,
  DOCUMENT_STATUS,
  LIST_FILTER_DEBOUNCE_MS,
  LIST_UPDATED_KEY,
  MAX_LIST_FILTERS,
} from '@features/content/Content.constants';
import { serverMessage } from '@features/content/Content.errors';
import { apiFailureOf } from '@lib/ApiFailure.errors';

import { listValueFieldsOf } from './Collection.columns';
import {
  changeFilterColumn,
  changeFilterMethod,
  conditionsOf,
  filterColumnsOf,
  isTypedFilterKind,
  newFilterRow,
  type FilterRow,
} from './ListFilter.rules';

const DEFAULT_SORT: SheetSort = { key: LIST_UPDATED_KEY, direction: 'desc' };

/** What one edit of a filter row changes; a value change of a typed column waits for typing to pause. */
export type FilterRowChange =
  | { join: FilterRow['join'] }
  | { columnKey: string }
  | { methodId: string }
  | { values: readonly string[] };

/** The message of a list request the API refused with `400` while a filter is applied, else none (any other failure is a load error). */
function refusalMessageOf(error: unknown, hasFilter: boolean): string | null {
  if (!hasFilter) return null;
  const failure = apiFailureOf(error);
  if (failure.kind !== 'http' || failure.status !== HTTP_STATUS.BAD_REQUEST) return null;
  const message = serverMessage(error);
  return typeof message === 'string' && message !== '' ? message : null;
}

/** The content type, one page of its drafts, and the page / sort / filter / selection state around them. */
export function useCollectionList(slug: string) {
  const { isReadOnly } = useCallerAccess();
  const { page, pageSize, setPage, setPageSize, sizes } = useTablePaging(
    CONTENT_LIST_PAGE_SIZE,
    isReadOnly ? CONTENT_REVIEWER_PAGE_SIZE_MAX : undefined,
  );
  const [sort, setSort] = useState<SheetSort>(DEFAULT_SORT);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [filterRows, setFilterRows] = useState<readonly FilterRow[]>([]);
  const [appliedRows, setAppliedRows] = useState<readonly FilterRow[]>([]);
  const [lastGoodList, setLastGoodList] = useState<DocumentList>();
  const [filteredSlug, setFilteredSlug] = useState(slug);
  const nextRowNumber = useRef(0);
  const applyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Filters belong to the open collection: another slug starts with none.
  if (filteredSlug !== slug) {
    setFilteredSlug(slug);
    setFilterRows([]);
    setAppliedRows([]);
    setLastGoodList(undefined);
  }

  const type = useContentTypeQuery(slug);
  const draftAndPublish = type.data?.draftAndPublish ?? false;
  /** Only who reads drafts gets the Status of a document, as a column and as a filter (CE-20, CE-21). */
  const readsDrafts = useDocumentReadMode() === DOCUMENT_STATUS.DRAFT && draftAndPublish;
  const isCollection = type.data?.kind === COLLECTION_KIND;
  const sortParam = `${sort.direction === 'desc' ? '-' : ''}${sort.key}`;
  const valueFields = useMemo(() => listValueFieldsOf(type.data?.fields ?? []), [type.data]);
  const filterColumns = useMemo(
    () => filterColumnsOf(valueFields, readsDrafts),
    [valueFields, readsDrafts],
  );
  const conditions = useMemo(
    () => conditionsOf(appliedRows, filterColumns),
    [appliedRows, filterColumns],
  );
  const documents = useDocumentListQuery(
    slug,
    page,
    pageSize,
    sortParam,
    draftAndPublish,
    type.isSuccess && isCollection,
    conditions,
  );

  // A refused filter leaves the query without data; the table keeps the last page that loaded.
  if (
    documents.data !== undefined &&
    !documents.isPlaceholderData &&
    documents.data !== lastGoodList
  ) {
    setLastGoodList(documents.data);
  }
  const filterRefusal = documents.isError
    ? refusalMessageOf(documents.error, conditions.length > 0)
    : null;
  const shownList = filterRefusal === null ? documents.data : lastGoodList;
  const rows = shownList?.data ?? [];
  const meta = shownList?.meta;
  useClampedPage(page, setPage, meta);

  useEffect(() => () => clearTimeout(applyTimer.current), []);

  const clearSelection = () => setSelected(new Set());

  const applyFilters = (next: readonly FilterRow[]) => {
    clearTimeout(applyTimer.current);
    const isChange =
      JSON.stringify(conditionsOf(next, filterColumns)) !== JSON.stringify(conditions);
    setAppliedRows(next);
    if (!isChange) return;
    clearSelection();
    setPage(1);
  };

  const changeFilters = (next: readonly FilterRow[], isTyped: boolean) => {
    setFilterRows(next);
    clearTimeout(applyTimer.current);
    if (isTyped) {
      applyTimer.current = setTimeout(() => applyFilters(next), LIST_FILTER_DEBOUNCE_MS);
    } else {
      applyFilters(next);
    }
  };

  const columnOf = (key: string) => filterColumns.find((column) => column.key === key);

  return {
    type,
    draftAndPublish,
    readsDrafts,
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
    filterColumns,
    filterRows,
    /** True when at least one row is complete, so the list asks the API to filter. */
    hasAppliedFilters: conditions.length > 0,
    filterRefusal,
    canAddFilter: filterRows.length < MAX_LIST_FILTERS,
    addFilter: () => {
      const first = filterColumns[0];
      if (first === undefined || filterRows.length >= MAX_LIST_FILTERS) return;
      nextRowNumber.current += 1;
      changeFilters(
        [...filterRows, newFilterRow(`filter-${nextRowNumber.current}`, first, 'and')],
        false,
      );
    },
    removeFilter: (id: string) => {
      changeFilters(
        filterRows.filter((row) => row.id !== id),
        false,
      );
    },
    clearFilters: () => changeFilters([], false),
    changeFilter: (id: string, change: FilterRowChange) => {
      const row = filterRows.find((candidate) => candidate.id === id);
      if (row === undefined) return;
      const column = columnOf(row.columnKey);
      let next = row;
      let isTyped = false;
      if ('join' in change) next = { ...row, join: change.join };
      else if ('methodId' in change) next = changeFilterMethod(row, change.methodId);
      else if ('values' in change) {
        next = { ...row, values: change.values };
        isTyped = column !== undefined && isTypedFilterKind(column.kind);
      } else {
        const target = columnOf(change.columnKey);
        if (column === undefined || target === undefined) return;
        next = changeFilterColumn(row, column, target);
      }
      changeFilters(
        filterRows.map((candidate) => (candidate.id === id ? next : candidate)),
        isTyped,
      );
    },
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

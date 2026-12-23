import { useEffect, useMemo } from 'react';
import { TABLE_PAGE_SIZES } from '@components/Pagination';
import { useMediaQuery } from '@features/media/api/Media.queries';
import {
  MEDIA_DEFAULT_PAGE_SIZE,
  MEDIA_MIME_ALL,
  MEDIA_MIME_FILTER_VALUES,
} from '@features/media/Media.constants';
import type { MediaFiltersValue } from '@features/media/picker/MediaFilters';
import { useSearchParams } from 'react-router';

const QUERY_KEYS = {
  page: 'page',
  pageSize: 'pageSize',
  search: 'search',
  mimeType: 'mimeType',
} as const;
const FIRST_PAGE = 1;
const SEARCH_MAX_LENGTH = 100;

export interface LibraryQuery extends MediaFiltersValue {
  page: number;
  pageSize: number;
}

/** Reads the URL query; a missing or invalid value falls back to its default. */
function readQuery(params: URLSearchParams): LibraryQuery {
  const page = Number(params.get(QUERY_KEYS.page));
  const pageSize = Number(params.get(QUERY_KEYS.pageSize));
  const mimeType = params.get(QUERY_KEYS.mimeType) ?? MEDIA_MIME_ALL;
  return {
    page: Number.isInteger(page) && page >= FIRST_PAGE ? page : FIRST_PAGE,
    pageSize: TABLE_PAGE_SIZES.includes(pageSize) ? pageSize : MEDIA_DEFAULT_PAGE_SIZE,
    search: (params.get(QUERY_KEYS.search) ?? '').trim().slice(0, SEARCH_MAX_LENGTH),
    mimeType: MEDIA_MIME_FILTER_VALUES.includes(mimeType) ? mimeType : MEDIA_MIME_ALL,
  };
}

/** Writes only the values that differ from their defaults. */
function writeQuery(query: LibraryQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.page !== FIRST_PAGE) params.set(QUERY_KEYS.page, String(query.page));
  if (query.pageSize !== MEDIA_DEFAULT_PAGE_SIZE) {
    params.set(QUERY_KEYS.pageSize, String(query.pageSize));
  }
  if (query.search !== '') params.set(QUERY_KEYS.search, query.search);
  if (query.mimeType !== MEDIA_MIME_ALL) params.set(QUERY_KEYS.mimeType, query.mimeType);
  return params;
}

/** The library's files for the page, page size and filters kept in the URL; a page past the last one moves back to it. */
export function useMediaLibraryQuery() {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useMemo(() => readQuery(searchParams), [searchParams]);
  const { page, pageSize, search, mimeType } = query;
  const media = useMediaQuery({ page, pageSize, search, mimeType });

  const showQuery = (next: LibraryQuery, options: { replace: boolean }) =>
    setSearchParams(writeQuery(next), options);
  const setPage = (next: number, options = { replace: false }) =>
    showQuery({ ...query, page: next }, options);

  const total = media.data?.meta.total;
  useEffect(() => {
    if (total === undefined) return;
    const lastPage = Math.max(FIRST_PAGE, Math.ceil(total / pageSize));
    if (page > lastPage) showQuery({ ...query, page: lastPage }, { replace: true });
  });

  return { query, media, showQuery, setPage };
}

export { FIRST_PAGE };

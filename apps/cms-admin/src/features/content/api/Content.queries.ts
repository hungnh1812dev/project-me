import { keepPreviousData, useQuery, type QueryClient } from '@tanstack/react-query';

import { useCallerAccess } from '../../access';
import {
  CONTENT_TYPE_SCHEMA_CACHE_MS,
  DOCUMENT_STATUS,
  type DocumentReadMode,
} from '../Content.constants';
import type { DocumentStats, ListCondition } from './Content.api';
import { useContentApi } from './ContentApi.context';

/** A stable empty list, so an unfiltered list keeps one query key. */
const NO_CONDITIONS: readonly ListCondition[] = [];

/** Every content query key; pages invalidate through these, never with literals. */
export const CONTENT_QUERY_KEYS = {
  list: (slug: string) => ['content', 'list', slug] as const,
  type: (slug: string) => ['content', 'type', slug] as const,
  single: (slug: string) => ['content', 'single', slug] as const,
  document: (slug: string, documentId: string) =>
    ['content', 'document', slug, documentId] as const,
  presence: (slug: string, documentId: string) =>
    ['content', 'presence', slug, documentId] as const,
  documentStats: ['content', 'document-stats'] as const,
  presenceSingle: (slug: string) => ['content', 'presence', slug] as const,
} as const;

/**
 * The one place that says which cached answers a document write makes stale:
 * every list of the type, its single read and, with a document id, that document's draft.
 */
export async function invalidateDocumentQueries(
  queryClient: QueryClient,
  slug: string,
  documentId?: string,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: CONTENT_QUERY_KEYS.list(slug) }),
    queryClient.invalidateQueries({ queryKey: CONTENT_QUERY_KEYS.single(slug) }),
    documentId === undefined
      ? undefined
      : queryClient.invalidateQueries({ queryKey: CONTENT_QUERY_KEYS.document(slug, documentId) }),
  ]);
}

const DOCUMENT_STATS_INTERVAL_MS = 30 * 60_000;
const DOCUMENT_STATS_MIN_WAIT_MS = 60_000;

/** Waits for the next count of cms-api, so a shown number is not two intervals old. */
function untilNextCount(stats: DocumentStats | undefined): number {
  if (stats === undefined) return DOCUMENT_STATS_INTERVAL_MS;
  const wait = Date.parse(stats.countedAt) + DOCUMENT_STATS_INTERVAL_MS - Date.now();
  return Math.min(Math.max(wait, DOCUMENT_STATS_MIN_WAIT_MS), DOCUMENT_STATS_INTERVAL_MS);
}

/** Totals by state (CE-25), for a caller granted the home page charts; asked again every 30 minutes. */
export function useDocumentStats() {
  const api = useContentApi();
  const caller = useCallerAccess();
  return useQuery({
    queryKey: CONTENT_QUERY_KEYS.documentStats,
    queryFn: () => api.documentStats(),
    enabled: caller.isReady && caller.can('activity_stats', 'read'),
    staleTime: DOCUMENT_STATS_INTERVAL_MS,
    refetchInterval: ({ state }) => untilNextCount(state.data),
    refetchOnWindowFocus: false,
  });
}

/** A reviewer only reads what is published; everyone else works on the draft. */
export function useDocumentReadMode(): DocumentReadMode {
  return useCallerAccess().isReadOnly ? DOCUMENT_STATUS.PUBLISHED : DOCUMENT_STATUS.DRAFT;
}

/** One page of a collection (the draft rows of draft-and-publish types, unless the caller only reads). */
export function useDocumentListQuery(
  slug: string,
  page: number,
  pageSize: number,
  sort: string | undefined,
  draftAndPublish: boolean,
  enabled: boolean,
  conditions: readonly ListCondition[] = NO_CONDITIONS,
) {
  const api = useContentApi();
  const readMode = useDocumentReadMode();
  const status = draftAndPublish || readMode === DOCUMENT_STATUS.PUBLISHED ? readMode : undefined;
  return useQuery({
    queryKey: [
      ...CONTENT_QUERY_KEYS.list(slug),
      { page, pageSize, sort, readMode, status, conditions },
    ],
    queryFn: () => api.list(slug, { page, pageSize, sort, status, conditions }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** One document, read in the caller's read mode (the draft for draft-and-publish types, unless it only reads). */
export function useDocumentQuery(
  slug: string,
  documentId: string | undefined,
  draftAndPublish: boolean,
  enabled: boolean,
) {
  const api = useContentApi();
  const readMode = useDocumentReadMode();
  const effectiveMode = draftAndPublish ? readMode : DOCUMENT_STATUS.PUBLISHED;
  return useQuery({
    queryKey: [...CONTENT_QUERY_KEYS.document(slug, documentId ?? ''), effectiveMode],
    queryFn: () => api.getDocument(slug, documentId ?? '', effectiveMode),
    enabled: documentId !== undefined && enabled,
  });
}

/** The one document of a single type (`null` when it has none), read in the caller's read mode. */
export function useSingleDocumentQuery(slug: string, draftAndPublish: boolean, enabled: boolean) {
  const api = useContentApi();
  const readMode = useDocumentReadMode();
  const effectiveMode = draftAndPublish ? readMode : DOCUMENT_STATUS.PUBLISHED;
  return useQuery({
    queryKey: [...CONTENT_QUERY_KEYS.single(slug), effectiveMode],
    queryFn: () => api.getSingle(slug, effectiveMode),
    enabled,
  });
}

/** One content type's schema, kept for the schema cache length so remounts, focus and reconnects send nothing (ADM-14). */
export function useContentTypeQuery(slug: string) {
  const api = useContentApi();
  return useQuery({
    queryKey: CONTENT_QUERY_KEYS.type(slug),
    queryFn: () => api.getContentType(slug),
    staleTime: CONTENT_TYPE_SCHEMA_CACHE_MS,
    gcTime: CONTENT_TYPE_SCHEMA_CACHE_MS,
  });
}

/** After a saved schema: reads the type again at once when it was kept, else the next open reads it. */
export function refreshContentTypeSchema(queryClient: QueryClient, slug: string): Promise<void> {
  return queryClient.invalidateQueries({
    queryKey: CONTENT_QUERY_KEYS.type(slug),
    refetchType: 'all',
  });
}

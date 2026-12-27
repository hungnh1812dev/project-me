import { useMutation, useQuery } from '@tanstack/react-query';

import { CONTENT_TYPES_CATALOG_CACHE_MS } from './ContentTypes.constants';
import { useContentTypesApi } from './ContentTypesApi.context';

export const CONTENT_TYPES_QUERY_KEY = ['content-types', 'catalog'] as const;

/** The content-types catalog; one key, so every page that reads it shares one request. */
export function useContentTypesQuery() {
  const { listContentTypes } = useContentTypesApi();
  return useQuery({
    queryKey: CONTENT_TYPES_QUERY_KEY,
    queryFn: listContentTypes,
    staleTime: CONTENT_TYPES_CATALOG_CACHE_MS,
  });
}

export const SCHEMA_SAVE_STATUS_QUERY_KEY = ['content-types', 'schema-save-status'] as const;

/**
 * Reads the save switch once when the page opens: no refetch on focus
 * or interval, no retry. Any failure counts as off. `isActive: false` sends
 * no request (the caller may not use the save).
 */
export function useSchemaSaveStatus({ isActive = true }: { isActive?: boolean } = {}) {
  const { getSchemaSaveStatus } = useContentTypesApi();
  const query = useQuery({
    queryKey: SCHEMA_SAVE_STATUS_QUERY_KEY,
    queryFn: getSchemaSaveStatus,
    enabled: isActive,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: Infinity,
  });
  return {
    isEnabled: query.isSuccess && query.data.enabled,
    isLoading: isActive && query.isPending,
  };
}

/** Saves a definition into the schema folder; never retried, `isPending` while it runs. */
export function useSaveSchema() {
  const { saveSchema } = useContentTypesApi();
  return useMutation({ mutationFn: saveSchema, retry: false });
}

/** Deletes a type from the schema folder; never retried, like a save. */
export function useDeleteSchema() {
  const { deleteSchema } = useContentTypesApi();
  return useMutation({ mutationFn: deleteSchema, retry: false });
}

export const SCHEMA_FILES_QUERY_KEY = ['content-types', 'schema-files'] as const;

/**
 * Lists the schema folder each time it is opened: nothing is kept between
 * openings, no retry, no refetch on focus. Idle while closed.
 */
export function useSchemaFiles(isOpen: boolean) {
  const { listSchemaFiles } = useContentTypesApi();
  const query = useQuery({
    queryKey: SCHEMA_FILES_QUERY_KEY,
    queryFn: listSchemaFiles,
    enabled: isOpen,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: 0,
    gcTime: 0,
  });
  return {
    data: query.data,
    error: query.error,
    isLoading: query.isFetching,
    isError: query.isError,
    refetch: query.refetch,
  };
}

/** Reads one schema file as text; never retried, `isPending` while it runs. */
export function useLoadSchemaFile() {
  const { getSchemaFile } = useContentTypesApi();
  return useMutation({ mutationFn: (slug: string) => getSchemaFile(slug), retry: false });
}

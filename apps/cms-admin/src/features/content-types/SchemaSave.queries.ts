import { useMutation, useQuery } from '@tanstack/react-query';

import { useContentTypesApi } from './ContentTypesApi.context';

export const SCHEMA_SAVE_STATUS_QUERY_KEY = ['content-types', 'schema-save-status'] as const;

/**
 * Reads the save switch once when the page opens: no refetch on focus
 * or interval, no retry. Any failure counts as off.
 */
export function useSchemaSaveStatus() {
  const { getSchemaSaveStatus } = useContentTypesApi();
  const query = useQuery({
    queryKey: SCHEMA_SAVE_STATUS_QUERY_KEY,
    queryFn: getSchemaSaveStatus,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: Infinity,
  });
  return { isEnabled: query.isSuccess && query.data.enabled, isLoading: query.isPending };
}

/** Saves a definition into the schema folder; never retried, `isPending` while it runs. */
export function useSaveSchema() {
  const { saveSchema } = useContentTypesApi();
  return useMutation({ mutationFn: saveSchema, retry: false });
}

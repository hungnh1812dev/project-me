import { apiFailureOf } from '@apis/client/ApiFailure.errors';
import { REVIEWER_READ_CACHE_MS } from '@configs/Auth.constants';
import { API_ERROR_CODES, HEALTH_QUERY_RETRY, HTTP_STATUS } from '@configs/Http.constants';
import { keepPreviousData, useQuery, type QueryClient } from '@tanstack/react-query';

import { REVIEWER_SESSIONS_PAGE_SIZE } from './Reviewer.constants';
import { useReviewerApi } from './ReviewerApi.context';

export const REVIEWER_QUERY_KEYS = {
  enabled: ['reviewer', 'enabled'],
  access: ['reviewer', 'access'],
  sessions: ['reviewer', 'sessions'],
} as const;

/** The server answers 404 REVIEWER_FEATURE_OFF while its REVIEWER_FEATURE_ENABLED switch is off. */
export function isReviewerFeatureOff(error: unknown): boolean {
  const failure = apiFailureOf(error);
  return (
    failure.kind === 'http' &&
    failure.status === HTTP_STATUS.NOT_FOUND &&
    failure.errorCode === API_ERROR_CODES.REVIEWER_FEATURE_OFF
  );
}

/** A 4xx answer is final (switch off, not allowed); only network and 5xx retry. */
function shouldRetry(failureCount: number, error: unknown): boolean {
  const failure = apiFailureOf(error);
  if (failure.kind === 'http' && failure.status < HTTP_STATUS.SERVER_ERROR_MIN) {
    return false;
  }
  return failureCount < HEALTH_QUERY_RETRY;
}

export function useReviewerEnabledQuery() {
  const api = useReviewerApi();
  return useQuery({
    queryKey: REVIEWER_QUERY_KEYS.enabled,
    queryFn: api.isEnabled,
    retry: shouldRetry,
  });
}

export function useReviewerSessionsQuery(page: number) {
  const api = useReviewerApi();
  return useQuery({
    queryKey: [...REVIEWER_QUERY_KEYS.sessions, page],
    queryFn: () => api.listSessions(page, REVIEWER_SESSIONS_PAGE_SIZE),
    placeholderData: keepPreviousData,
    retry: shouldRetry,
  });
}

/**
 * Whether a visitor can enter now. Any refusal or failure reads as closed (no retry on a 4xx).
 * The answer is kept for the read cache length for every visitor (RV-17): the sign-in page has
 * no reviewer session, so the query holds its own staleTime.
 */
export function useReviewerAccessQuery() {
  const api = useReviewerApi();
  const query = useQuery({
    queryKey: REVIEWER_QUERY_KEYS.access,
    queryFn: async () => (await api.getStatus()).isOpen,
    staleTime: REVIEWER_READ_CACHE_MS,
    retry: shouldRetry,
  });
  return { ...query, isOpen: query.data === true };
}

/** Hides the entry button at once, and marks the kept status stale so the next visit asks again. */
export function markReviewerEntryClosed(queryClient: QueryClient): void {
  queryClient.setQueryData(REVIEWER_QUERY_KEYS.access, false);
  void queryClient.invalidateQueries({ queryKey: REVIEWER_QUERY_KEYS.access, refetchType: 'none' });
}

import { REVIEWER_READ_CACHE_MS } from '@config/Auth.constants';
import { BASE_QUERY_DEFAULTS } from '@lib/QueryClient.setup';
import type { DefaultOptions, QueryClient } from '@tanstack/react-query';

import { selectSessionKind, type SessionKind } from '../session/store/Auth.slice';
import type { AuthRootState } from '../session/store/useAuthSelector';

/**
 * RV-17: a reviewer session keeps every read for the cache length, so the
 * default applies to any screen a reviewer can reach. Any other kind, or no
 * session, reads with the base defaults.
 */
export function readCacheDefaultsFor(
  sessionKind: SessionKind,
  baseDefaults: DefaultOptions = BASE_QUERY_DEFAULTS,
): DefaultOptions {
  if (sessionKind !== 'reviewer') return baseDefaults;
  return {
    ...baseDefaults,
    queries: {
      ...baseDefaults.queries,
      staleTime: REVIEWER_READ_CACHE_MS,
      gcTime: REVIEWER_READ_CACHE_MS,
    },
  };
}

interface AuthStateSource {
  getState: () => AuthRootState;
  subscribe: (listener: () => void) => () => void;
}

/** Applies the defaults of the store's session kind (over the client's own defaults, which return when it ends) now and on every change; returns the stop function. */
export function followReviewerReadCache(store: AuthStateSource, queryClient: QueryClient) {
  const baseDefaults = queryClient.getDefaultOptions();
  let appliedKind: SessionKind | null = null;
  const apply = () => {
    const kind = selectSessionKind(store.getState());
    if (kind === appliedKind) return;
    appliedKind = kind;
    queryClient.setDefaultOptions(readCacheDefaultsFor(kind, baseDefaults));
  };
  apply();
  return store.subscribe(apply);
}

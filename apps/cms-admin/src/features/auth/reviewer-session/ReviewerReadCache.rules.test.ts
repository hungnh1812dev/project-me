import { REVIEWER_READ_CACHE_MS } from '@config/Auth.constants';
import { BASE_QUERY_DEFAULTS, createQueryClient } from '@lib/QueryClient.setup';
import { QueryClient } from '@tanstack/react-query';

import { reviewerGrantReceived, signedOut } from '../session/store/Auth.slice';
import { createAuthTestStore } from '../session/store/AuthStore.fixture';
import { followReviewerReadCache, readCacheDefaultsFor } from './ReviewerReadCache.rules';

const GRANT = { accessToken: 'reviewer-token', readableSubjects: ['backups'] };

function setup() {
  const store = createAuthTestStore();
  const queryClient = createQueryClient();
  followReviewerReadCache(store, queryClient);
  return { store, queryClient };
}

/** Two reads of one key, as a screen remounting would do. */
async function readTwice(queryClient: QueryClient, fetcher: () => Promise<string>) {
  await queryClient.fetchQuery({ queryKey: ['k'], queryFn: fetcher });
  await queryClient.ensureQueryData({ queryKey: ['k'], queryFn: fetcher, revalidateIfStale: true });
}

describe('readCacheDefaultsFor', () => {
  it('keeps reads for the cache length in a reviewer session only', () => {
    expect(readCacheDefaultsFor('reviewer').queries).toMatchObject({
      staleTime: REVIEWER_READ_CACHE_MS,
      gcTime: REVIEWER_READ_CACHE_MS,
    });
    expect(readCacheDefaultsFor('account')).toBe(BASE_QUERY_DEFAULTS);
  });

  it('leaves the retry rule unchanged for a reviewer', () => {
    expect(readCacheDefaultsFor('reviewer').queries?.retry).toBe(
      BASE_QUERY_DEFAULTS.queries?.retry,
    );
  });
});

describe('followReviewerReadCache', () => {
  it('starts with the base defaults for an account session', () => {
    const { queryClient } = setup();
    expect(queryClient.getDefaultOptions().queries?.staleTime).toBeUndefined();
  });

  it('reuses an answer within the length and asks again after it (reviewer)', async () => {
    vi.useFakeTimers();
    try {
      const { store, queryClient } = setup();
      store.dispatch(reviewerGrantReceived(GRANT));
      const fetcher = vi.fn<() => Promise<string>>().mockResolvedValue('x');
      await readTwice(queryClient, fetcher);
      expect(fetcher).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(REVIEWER_READ_CACHE_MS + 1);
      await queryClient.ensureQueryData({
        queryKey: ['k'],
        queryFn: fetcher,
        revalidateIfStale: true,
      });
      expect(fetcher).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks again on every read for an account session', async () => {
    const { queryClient } = setup();
    const fetcher = vi.fn<() => Promise<string>>().mockResolvedValue('x');
    await readTwice(queryClient, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('turns window-focus refetch off in effect: a fresh reviewer answer is not stale', async () => {
    const { store, queryClient } = setup();
    store.dispatch(reviewerGrantReceived(GRANT));
    await queryClient.fetchQuery({ queryKey: ['k'], queryFn: () => Promise.resolve('x') });
    expect(
      queryClient
        .getQueryCache()
        .find({ queryKey: ['k'] })
        ?.isStale(),
    ).toBe(false);
  });

  it('restores the base defaults when the session ends', () => {
    const { store, queryClient } = setup();
    store.dispatch(reviewerGrantReceived(GRANT));
    expect(queryClient.getDefaultOptions().queries?.staleTime).toBe(REVIEWER_READ_CACHE_MS);
    store.dispatch(signedOut());
    expect(queryClient.getDefaultOptions().queries?.staleTime).toBeUndefined();
  });

  it('keeps no failed read as data', async () => {
    const { store, queryClient } = setup();
    store.dispatch(reviewerGrantReceived(GRANT));
    const fetcher = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue('ok');
    await expect(
      queryClient.fetchQuery({ queryKey: ['k'], queryFn: fetcher, retry: false }),
    ).rejects.toThrow('boom');
    expect(queryClient.getQueryData(['k'])).toBeUndefined();
    await expect(queryClient.fetchQuery({ queryKey: ['k'], queryFn: fetcher })).resolves.toBe('ok');
  });
});

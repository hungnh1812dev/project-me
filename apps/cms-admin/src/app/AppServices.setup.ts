import { REFRESH_LOCK_NAME, SESSION_CHANNEL_NAME } from '@configs/Auth.constants';
import {
  accessTokenOf,
  browserCrossTabOptions,
  createAuthApi,
  createSession,
  followReviewerReadCache,
  installAuthInterceptor,
  sessionKindOf,
} from '@features/auth/AuthWiring.setup';
import { FEATURE_LIST } from '@features/Features.registry';
import { createReviewerApi } from '@features/reviewer/Reviewer.api';
import type { QueryClient } from '@tanstack/react-query';
import type { AxiosInstance } from 'axios';

import { createAppStore } from './App.store';

/** Wires store, session, every feature API and the client's auth interceptor. */
export function createAppServices(client: AxiosInstance, queryClient: QueryClient) {
  const store = createAppStore();
  followReviewerReadCache(store, queryClient);
  const reviewerApi = createReviewerApi(client);
  const session = createSession({
    dispatch: store.dispatch,
    authApi: createAuthApi(client),
    getSessionKind: () => sessionKindOf(store.getState()),
    getReviewerPass: () => reviewerApi,
    onSessionEnded: () => queryClient.clear(),
    crossTab: browserCrossTabOptions(REFRESH_LOCK_NAME, SESSION_CHANNEL_NAME),
  });
  const removeInterceptor = installAuthInterceptor(client, {
    getAccessToken: () => accessTokenOf(store.getState()),
    refreshAccessToken: session.refreshAccessToken,
    shouldRenewEveryCall: () => sessionKindOf(store.getState()) === 'reviewer',
    onSessionExpired: session.expire,
    onRequestSent: session.markRequest,
  });
  const apiProviders = FEATURE_LIST.flatMap((feature) => feature.apiServices ?? []).map((service) =>
    service.provideFor(client),
  );
  return { store, session, apiProviders, queryClient, removeInterceptor };
}

export type AppServices = ReturnType<typeof createAppServices>;

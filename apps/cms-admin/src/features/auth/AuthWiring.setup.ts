import { authSlice, selectAccessToken, selectSessionKind } from './session/store/Auth.slice';
import type { AuthRootState } from './session/store/useAuthSelector';

/**
 * Entry for `src/app/**` only (lint-enforced): what composing the store,
 * the session and the API client needs. Features use `./index.ts`.
 */
export { createAuthApi } from './login/Auth.api';
export { browserCrossTabOptions } from './session/refresh/CrossTabRefresh';
export { installAuthInterceptor } from './session/refresh/Auth.interceptor';
export { followReviewerReadCache } from './reviewer-session/ReviewerReadCache.rules';
export { createSession, type ReviewerPassPort } from './session/Session';

/** Reducer map, so the state key stays owned by auth. */
export const authReducer = { [authSlice.reducerPath]: authSlice.reducer };

export const accessTokenOf = (state: AuthRootState) => selectAccessToken(state);

export const sessionKindOf = (state: AuthRootState) => selectSessionKind(state);

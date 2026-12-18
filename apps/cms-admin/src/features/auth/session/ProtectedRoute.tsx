import { APP_ROUTES, REVIEWER_BLOCKED_PATHS } from '@config/App.routes';
import { matchPath, Navigate, Outlet, useLocation } from 'react-router';

import { SessionLoading } from './SessionLoading';
import { selectSessionKind, selectSessionStatus } from './store/Auth.slice';
import { useAuthSelector } from './store/useAuthSelector';

/** Where to return after signing in; kept in router state, not the URL. */
export interface LoginLocationState {
  from?: string;
}

/** Renders child routes only for a signed-in user; a reviewer is also kept off its blocked routes. */
export function ProtectedRoute() {
  const status = useAuthSelector(selectSessionStatus);
  const sessionKind = useAuthSelector(selectSessionKind);
  const location = useLocation();

  if (status === 'unknown') return <SessionLoading />;
  if (status === 'anonymous') {
    const state: LoginLocationState = {
      from: `${location.pathname}${location.search}`,
    };
    return <Navigate to={APP_ROUTES.LOGIN} replace state={state} />;
  }
  const isBlockedForReviewer =
    sessionKind === 'reviewer' &&
    REVIEWER_BLOCKED_PATHS.some((path) => matchPath(path, location.pathname) !== null);
  if (isBlockedForReviewer) return <Navigate to={APP_ROUTES.HOME} replace />;
  return <Outlet />;
}

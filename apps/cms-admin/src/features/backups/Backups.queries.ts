import { APP_ROUTES } from '@config/App.routes';
import { API_ERROR_CODES, HEALTH_QUERY_RETRY, HTTP_STATUS } from '@config/Http.constants';
import { COMMON_TEXT } from '@config/locales';
import type { NavItem, NavItemsState } from '@config/NavSections.constants';
import { apiFailureOf } from '@lib/ApiFailure.errors';
import { useQuery } from '@tanstack/react-query';
import { DatabaseBackup } from 'lucide-react';

import { useCallerAccess } from '../access';
import { useBackupsApi } from './BackupsApi.context';

/** BK-9: the page cuts the one list answer into pages of this many rows. */
export const BACKUPS_PAGE_SIZE = 10;

export const BACKUPS_QUERY_KEYS = {
  list: ['backups', 'list'],
} as const;

/** The owner-only rule has no permission subject; this names the link for the shell's check. */
const BACKUPS_NAV_ITEM: NavItem = {
  label: COMMON_TEXT.nav.backups,
  icon: DatabaseBackup,
  path: APP_ROUTES.BACKUPS,
  section: 'utilities',
  subject: 'backups',
  action: 'read',
};

/** The server answers 404 BACKUPS_NOT_CONFIGURED while the bucket keys are unset. */
export function isBackupsNotConfigured(error: unknown): boolean {
  const failure = apiFailureOf(error);
  return (
    failure.kind === 'http' &&
    failure.status === HTTP_STATUS.NOT_FOUND &&
    failure.errorCode === API_ERROR_CODES.BACKUPS_NOT_CONFIGURED
  );
}

export function isBackupsRateLimited(error: unknown): boolean {
  return apiFailureOf(error).kind === 'rate-limited';
}

/** A 4xx answer is final (not configured, not the owner, rate limited); only network and 5xx retry. */
function shouldRetry(failureCount: number, error: unknown): boolean {
  const failure = apiFailureOf(error);
  if (failure.kind === 'rate-limited') return false;
  if (failure.kind === 'http' && failure.status < HTTP_STATUS.SERVER_ERROR_MIN) {
    return false;
  }
  return failureCount < HEALTH_QUERY_RETRY;
}

/** The owner, or an actor holding `backups: read` (D20); anyone else never sends the request. */
export function useCanReadBackups(): boolean {
  const caller = useCallerAccess();
  return caller.isOwner || (caller.isReady && caller.can('backups', 'read'));
}

/**
 * Loads when the page opens (BK-8) and again on every mount. Focus and reconnect
 * never reload: the server limits `GET /backups` per actor (D20), so only a
 * mount or the Refresh button spends a request.
 */
export function useBackupsQuery() {
  const api = useBackupsApi();
  const canRead = useCanReadBackups();
  return useQuery({
    queryKey: BACKUPS_QUERY_KEYS.list,
    queryFn: api.list,
    retry: shouldRetry,
    enabled: canRead,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/**
 * `backupsFeature.useNavItems`: the item shows for the owner and for a
 * reviewer that may read `backups`, and needs no request; the page reports a missing backup storage after its refresh (D20).
 */
export function useBackupsNavItems(): NavItemsState {
  const caller = useCallerAccess();
  return {
    items: caller.can(BACKUPS_NAV_ITEM.subject, BACKUPS_NAV_ITEM.action) ? [BACKUPS_NAV_ITEM] : [],
    isLoading: false,
    hasFailed: false,
    retry: () => undefined,
  };
}

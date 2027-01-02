import { APP_ROUTES } from '@config/App.routes';
import { COMMON_TEXT } from '@config/locales';
import type { NavItem, NavItemsState } from '@config/NavSections.constants';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';

import { useCallerAccess } from '../access';
import {
  AUDIT_LOGS_PAGE_SIZE,
  type ActivityStatsDays,
  type AuditActorType,
  type AuditLogListParams,
  type PurgeAuditLogsInput,
  type SignInStatsRange,
} from './AuditLogs.api';
import { useAuditLogsApi } from './AuditLogsApi.context';

export const AUDIT_LOGS_QUERY_KEY = ['audit-logs'] as const;

/** As long as cms-api keeps one answer (SA-23). */
const SIGN_IN_STATS_STALE_MS = 60_000;

/** What the page filters by. `from` and `to` are local `YYYY-MM-DDTHH:mm` values, empty when unset. */
export interface AuditLogFilter {
  page: number;
  from: string;
  to: string;
  action: string;
  actorType: AuditActorType | '';
  reviewerOnly: boolean;
  reviewerSessionId: string;
  origin: string;
  authMethod: string;
  failuresOnly: boolean;
  requestId: string;
  ipHash: string;
  accountId: string;
}

export const EMPTY_AUDIT_LOG_FILTER: AuditLogFilter = {
  page: 1,
  from: '',
  to: '',
  action: '',
  actorType: '',
  reviewerOnly: false,
  reviewerSessionId: '',
  origin: '',
  authMethod: '',
  failuresOnly: false,
  requestId: '',
  ipHash: '',
  accountId: '',
};

/** The owner-only rule has no permission subject; this names the link for the shell's check. */
const AUDIT_LOGS_NAV_ITEM: NavItem = {
  label: COMMON_TEXT.nav.auditLogs,
  icon: ScrollText,
  path: APP_ROUTES.AUDIT_LOGS,
  section: 'systemSettings',
  subject: 'audit_logs',
  action: 'read',
};

/** A local date-time becomes an ISO instant with the browser's offset applied; unreadable text is left out. */
function isoOf(local: string): string | undefined {
  if (local === '') return undefined;
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** Only the filters that are set go in the request. */
export function auditLogParamsOf(filter: AuditLogFilter, pageSize: number): AuditLogListParams {
  const from = isoOf(filter.from);
  const to = isoOf(filter.to);
  return {
    page: filter.page,
    pageSize,
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
    ...(filter.action === '' ? {} : { action: filter.action }),
    ...(filter.actorType === '' ? {} : { actorType: filter.actorType }),
    ...(filter.reviewerOnly ? { reviewerOnly: true as const } : {}),
    ...(filter.reviewerSessionId === '' ? {} : { reviewerSessionId: filter.reviewerSessionId }),
    ...(filter.origin === '' ? {} : { origin: filter.origin }),
    ...(filter.authMethod === '' ? {} : { authMethod: filter.authMethod }),
    ...(filter.failuresOnly ? { failuresOnly: true as const } : {}),
    ...(filter.requestId === '' ? {} : { requestId: filter.requestId }),
    ...(filter.ipHash === '' ? {} : { ipHash: filter.ipHash }),
    ...(filter.accountId === '' ? {} : { accountId: filter.accountId }),
  };
}

/** Owner only: another account's call would answer 403, so none is sent. */
export function useAuditLogs(filter: AuditLogFilter, pageSize: number) {
  const api = useAuditLogsApi();
  const caller = useCallerAccess();
  const params = auditLogParamsOf(filter, pageSize);
  return useQuery({
    queryKey: [...AUDIT_LOGS_QUERY_KEY, params],
    queryFn: () => api.list(params),
    placeholderData: keepPreviousData,
    enabled: caller.isOwner,
  });
}

/** Owner only. The summary takes the page's time range; its other filters do not apply. */
export function useSignInSummary(filter: AuditLogFilter, pageSize: number) {
  const api = useAuditLogsApi();
  const caller = useCallerAccess();
  const { page, from, to } = auditLogParamsOf(filter, pageSize);
  const params = {
    page,
    pageSize,
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
  };
  return useQuery({
    queryKey: [...AUDIT_LOGS_QUERY_KEY, 'sign-ins', params],
    queryFn: () => api.signIns(params),
    placeholderData: keepPreviousData,
    enabled: caller.isOwner,
  });
}

/** Owner only (SA-23). Asked again on window focus, as the owner looks here for an attack going on now. */
export function useSignInStats(range: SignInStatsRange) {
  const api = useAuditLogsApi();
  const caller = useCallerAccess();
  return useQuery({
    queryKey: [...AUDIT_LOGS_QUERY_KEY, 'sign-in-stats', range],
    queryFn: () => api.signInStats(range),
    placeholderData: keepPreviousData,
    enabled: caller.isOwner,
    staleTime: SIGN_IN_STATS_STALE_MS,
  });
}

/** Rows a purge of `from`..`to` would delete (the list's `meta.total` of a one-row page); off while the range is unset. */
export function useAuditLogRangeCount(range: { from: string; to: string }) {
  const api = useAuditLogsApi();
  const params = auditLogParamsOf({ ...EMPTY_AUDIT_LOG_FILTER, ...range }, AUDIT_LOGS_PAGE_SIZE);
  const isRangeSet = params.from !== undefined && params.to !== undefined;
  return useQuery({
    queryKey: [...AUDIT_LOGS_QUERY_KEY, 'range-count', params.from, params.to],
    queryFn: () => api.list({ ...params, page: 1, pageSize: 1 }),
    select: (page) => page.meta.total,
    placeholderData: keepPreviousData,
    enabled: isRangeSet,
  });
}

/** Owner purge (SA-6): on success the list and every count are fetched again. */
export function usePurgeAuditLogs() {
  const api = useAuditLogsApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PurgeAuditLogsInput) => api.purge(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: AUDIT_LOGS_QUERY_KEY }),
  });
}

/** The owner, or a role granted `activity_stats: read` (SA-18); anyone else never sends the request. */
export function useCanReadActivityStats(): boolean {
  const caller = useCallerAccess();
  return caller.isReady && caller.can('activity_stats', 'read');
}

/** The key sits under the audit log's, so an owner purge fetches the counts again too. */
export function useActivityStats(days: ActivityStatsDays) {
  const api = useAuditLogsApi();
  const canRead = useCanReadActivityStats();
  return useQuery({
    queryKey: [...AUDIT_LOGS_QUERY_KEY, 'activity-stats', days],
    queryFn: () => api.activityStats(days),
    placeholderData: keepPreviousData,
    enabled: canRead,
    refetchOnWindowFocus: false,
  });
}

/** `auditLogsFeature.useNavItems`: the System settings item shows for the owner only and needs no request (SA-3). */
export function useAuditLogsNavItems(): NavItemsState {
  const caller = useCallerAccess();
  return {
    items: caller.isOwner ? [AUDIT_LOGS_NAV_ITEM] : [],
    isLoading: false,
    hasFailed: false,
    retry: () => undefined,
  };
}

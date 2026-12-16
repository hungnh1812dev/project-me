import { APP_ROUTES } from '@configs/App.routes';
import { COMMON_TEXT } from '@configs/locales';
import type { NavItem, NavItemsState } from '@configs/NavSections.constants';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { useCallerAccess } from '../access';
import { AUDIT_LOGS_PAGE_SIZE, type AuditLogListParams } from './AuditLogs.api';
import { useAuditLogsApi } from './AuditLogsApi.context';

export const AUDIT_LOGS_QUERY_KEY = ['audit-logs'] as const;

/** What the page filters by. `from` and `to` are local `YYYY-MM-DDTHH:mm` values, empty when unset. */
export interface AuditLogFilter {
  page: number;
  from: string;
  to: string;
  action: string;
  reviewerOnly: boolean;
}

/** The owner-only rule has no permission subject; this names the link for the shell's check. */
const AUDIT_LOGS_NAV_ITEM: NavItem = {
  label: COMMON_TEXT.nav.auditLogs,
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
export function auditLogParamsOf(filter: AuditLogFilter): AuditLogListParams {
  const from = isoOf(filter.from);
  const to = isoOf(filter.to);
  return {
    page: filter.page,
    pageSize: AUDIT_LOGS_PAGE_SIZE,
    ...(from === undefined ? {} : { from }),
    ...(to === undefined ? {} : { to }),
    ...(filter.action === '' ? {} : { action: filter.action }),
    ...(filter.reviewerOnly ? { reviewerOnly: true as const } : {}),
  };
}

/** Owner only: another account's call would answer 403, so none is sent. */
export function useAuditLogs(filter: AuditLogFilter) {
  const api = useAuditLogsApi();
  const caller = useCallerAccess();
  const params = auditLogParamsOf(filter);
  return useQuery({
    queryKey: [...AUDIT_LOGS_QUERY_KEY, params],
    queryFn: () => api.list(params),
    placeholderData: keepPreviousData,
    enabled: caller.isOwner,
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

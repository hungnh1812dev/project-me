import {
  AUDIT_ACTOR_TYPES,
  AUDIT_IP_HASH_PATTERN,
  AUDIT_REQUEST_ID_PATTERN,
  AUDIT_REVIEWER_SESSION_ID_PATTERN,
  type AuditActorType,
} from '@features/audit-logs/AuditLogs.api';
import {
  EMPTY_AUDIT_LOG_FILTER,
  type AuditLogFilter,
} from '@features/audit-logs/AuditLogs.queries';

const FIRST_PAGE = 1;
const QUERY_KEYS = {
  page: 'page',
  from: 'from',
  to: 'to',
  action: 'action',
  actorType: 'actor',
  reviewerOnly: 'reviewer',
  reviewerSessionId: 'session',
  origin: 'origin',
  authMethod: 'method',
  failuresOnly: 'failures',
  requestId: 'request',
  ipHash: 'ip',
  accountId: 'account',
} as const;
const SWITCH_ON = '1';

/** The values the selects offer; a URL value outside them is dropped. */
export interface KnownFilterValues {
  actions: readonly string[];
  origins: readonly string[];
  methods: readonly string[];
}

const knownOrEmpty = (value: string | null, known: readonly string[]) =>
  value !== null && known.includes(value) ? value : '';

export const actorTypeOrEmpty = (value: string | null): AuditActorType | '' =>
  AUDIT_ACTOR_TYPES.find((type) => type === value) ?? '';

const matchingOrEmpty = (value: string | null, pattern: RegExp) =>
  value !== null && pattern.test(value) ? value : '';

export function readFilter(params: URLSearchParams, known: KnownFilterValues): AuditLogFilter {
  const page = Number(params.get(QUERY_KEYS.page));
  return {
    page: Number.isInteger(page) && page >= FIRST_PAGE ? page : FIRST_PAGE,
    from: params.get(QUERY_KEYS.from) ?? '',
    to: params.get(QUERY_KEYS.to) ?? '',
    action: knownOrEmpty(params.get(QUERY_KEYS.action), known.actions),
    actorType: actorTypeOrEmpty(params.get(QUERY_KEYS.actorType)),
    reviewerOnly: params.get(QUERY_KEYS.reviewerOnly) === SWITCH_ON,
    reviewerSessionId: matchingOrEmpty(
      params.get(QUERY_KEYS.reviewerSessionId),
      AUDIT_REVIEWER_SESSION_ID_PATTERN,
    ),
    origin: knownOrEmpty(params.get(QUERY_KEYS.origin), known.origins),
    authMethod: knownOrEmpty(params.get(QUERY_KEYS.authMethod), known.methods),
    failuresOnly: params.get(QUERY_KEYS.failuresOnly) === SWITCH_ON,
    requestId: matchingOrEmpty(params.get(QUERY_KEYS.requestId), AUDIT_REQUEST_ID_PATTERN),
    ipHash: matchingOrEmpty(params.get(QUERY_KEYS.ipHash), AUDIT_IP_HASH_PATTERN),
    accountId: params.get(QUERY_KEYS.accountId) ?? '',
  };
}

/** Writes only the values that differ from their defaults, so a reload keeps the filters. */
export function writeFilter(filter: AuditLogFilter): URLSearchParams {
  const params = new URLSearchParams();
  if (filter.page !== FIRST_PAGE) params.set(QUERY_KEYS.page, String(filter.page));
  if (filter.from !== '') params.set(QUERY_KEYS.from, filter.from);
  if (filter.to !== '') params.set(QUERY_KEYS.to, filter.to);
  if (filter.action !== '') params.set(QUERY_KEYS.action, filter.action);
  if (filter.actorType !== '') params.set(QUERY_KEYS.actorType, filter.actorType);
  if (filter.reviewerOnly) params.set(QUERY_KEYS.reviewerOnly, SWITCH_ON);
  if (filter.reviewerSessionId !== '') {
    params.set(QUERY_KEYS.reviewerSessionId, filter.reviewerSessionId);
  }
  if (filter.origin !== '') params.set(QUERY_KEYS.origin, filter.origin);
  if (filter.authMethod !== '') params.set(QUERY_KEYS.authMethod, filter.authMethod);
  if (filter.failuresOnly) params.set(QUERY_KEYS.failuresOnly, SWITCH_ON);
  if (filter.requestId !== '') params.set(QUERY_KEYS.requestId, filter.requestId);
  if (filter.ipHash !== '') params.set(QUERY_KEYS.ipHash, filter.ipHash);
  if (filter.accountId !== '') params.set(QUERY_KEYS.accountId, filter.accountId);
  return params;
}

/** A filter change always returns to the first page. */
export function writeChangedFilter(filter: AuditLogFilter, patch: Partial<AuditLogFilter>) {
  return writeFilter({ ...filter, page: FIRST_PAGE, ...patch });
}

export function isFiltered(filter: AuditLogFilter): boolean {
  return (Object.keys(EMPTY_AUDIT_LOG_FILTER) as (keyof AuditLogFilter)[]).some(
    (key) => key !== 'page' && filter[key] !== EMPTY_AUDIT_LOG_FILTER[key],
  );
}

import { API_ENDPOINTS } from '@config/Api.endpoints';
import type { AxiosInstance } from 'axios';

const { AUDIT_LOGS, ACTIVITY_STATS } = API_ENDPOINTS;

/** Default rows per page of the owner's log (SA-3; API max 100). */
export const AUDIT_LOGS_PAGE_SIZE = 10;

/** Who did it, as `GET /audit-logs` words it (SA-2). */
export type AuditLogActor =
  | { type: 'account'; displayName: string; roleName: string }
  /** A reviewer whose account is gone (SA-16). */
  | { type: 'reviewer_session'; sessionId: string }
  | { type: 'deleted_account' }
  | { type: 'unknown_email'; emailHashPrefix?: string }
  | { type: 'anonymous' }
  | { type: 'api_token'; name: string | null }
  | { type: 'system' };

/** Request ids are 1 to 128 of these characters; the API answers 400 for anything else (SA-14). */
export const AUDIT_REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

/** An IP hash is 64 lower-case hex characters; the API answers 400 for anything else (SA-14). */
export const AUDIT_IP_HASH_PATTERN = /^[0-9a-f]{64}$/;

/** Who did it, as `GET /audit-logs` names the actor types. */
export const AUDIT_ACTOR_TYPES = ['account', 'api_token', 'system'] as const;
export type AuditActorType = (typeof AUDIT_ACTOR_TYPES)[number];

/** The id of one reviewer session, as the event details show it. */
export const AUDIT_REVIEWER_SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{1,100}$/;

/** The browser read from the stored user agent; `Other` names a family the API does not know. */
export interface AuditLogBrowser {
  name: string;
  version: string | null;
  os: string;
}

/** One changed field of a security write; `redacted` stands for a value that is not stored (SA-13). */
export interface AuditLogChange {
  field: string;
  before: unknown;
  after: unknown;
}

/** One row of `GET /audit-logs`. `metadata` is shown as stored: field names and fixed values only. */
export interface AuditLogRow {
  id: string;
  createdAt: string;
  action: string;
  actor: AuditLogActor;
  subject: string | null;
  targetId: string | null;
  requestId: string | null;
  origin: string | null;
  authMethod: string | null;
  failureReason: string | null;
  userAgent: string | null;
  browser: AuditLogBrowser | null;
  ipHash: string | null;
  changes: AuditLogChange[] | null;
  metadata: unknown;
}

export interface AuditLogsPage {
  data: AuditLogRow[];
  meta: { page: number; pageSize: number; total: number; oldestAt: string | null };
}

/** Query parameters of the list: `from` and `to` are ISO date-times. */
export interface AuditLogListParams {
  page: number;
  pageSize: number;
  from?: string;
  to?: string;
  action?: string;
  actorType?: AuditActorType;
  reviewerOnly?: true;
  reviewerSessionId?: string;
  origin?: string;
  authMethod?: string;
  failuresOnly?: true;
  requestId?: string;
  ipHash?: string;
  accountId?: string;
}

/** Query parameters of the sign-in summary: the same range as the list. */
export type SignInSummaryParams = Pick<AuditLogListParams, 'page' | 'pageSize' | 'from' | 'to'>;

/** One identity of `GET /audit-logs/sign-ins` (SA-12); `accountId` is null when no account can be opened. */
export interface SignInSummaryEntry {
  actor: AuditLogActor;
  accountId: string | null;
  successCount: number;
  failureCount: number;
  failuresByReason: Record<string, number>;
  methods: string[];
  lastSucceededAt: string | null;
  lastFailedAt: string | null;
  lastOrigin: string | null;
}

export interface SignInSummaryPage {
  data: SignInSummaryEntry[];
  meta: { page: number; pageSize: number; total: number };
}

/** Body of `POST /audit-logs/purge`: the ISO range to delete and the owner's re-authentication. */
export interface PurgeAuditLogsInput {
  from: string;
  to: string;
  password: string;
  code: string;
}

/** The ranges `GET /activity-stats` takes; any other value answers 400 (SA-18). */
export const ACTIVITY_STATS_DAYS = [7, 30] as const;
export type ActivityStatsDays = (typeof ACTIVITY_STATS_DAYS)[number];

/** Counts only, the same for every caller. Days are whole UTC days (`YYYY-MM-DD`) that end yesterday. */
export interface ActivityStats {
  days: ActivityStatsDays;
  from: string;
  to: string;
  /** First day whose rows are all still stored; null when there is none. */
  dataFrom: string | null;
  daily: { date: string; reviewerVisits: number; reviewerReads: number }[];
  groups: { group: 'reviewer' | 'media'; count: number }[];
}

/** The ranges `GET /audit-logs/sign-in-stats` takes; any other value answers 400 (SA-23). */
export const SIGN_IN_STATS_RANGES = ['24h', '7d', '30d'] as const;
export type SignInStatsRange = (typeof SIGN_IN_STATS_RANGES)[number];

export interface SignInCounts {
  succeeded: number;
  failed: number;
  /** Refused by a rate limit or the human check, before the password or code was looked at. */
  blocked: number;
}

/** Owner only. The last bucket is the running hour or UTC day. */
export interface SignInStats {
  range: SignInStatsRange;
  bucket: 'hour' | 'day';
  /** Time of the oldest stored row when the range starts before it. */
  storedFrom: string | null;
  buckets: (SignInCounts & { start: string })[];
  totals: SignInCounts;
  signals: { failedSources: number; unknownEmails: number; wrongCodes: number };
  /** About the last 24 hours, whatever the range. */
  alerts: ('many_unsuccessful' | 'wrong_codes')[];
}

export function createAuditLogsApi(client: AxiosInstance) {
  return {
    list: async (params: AuditLogListParams): Promise<AuditLogsPage> => {
      const { data } = await client.get<AuditLogsPage>(AUDIT_LOGS.LIST, { params });
      return data;
    },
    signIns: async (params: SignInSummaryParams): Promise<SignInSummaryPage> => {
      const { data } = await client.get<SignInSummaryPage>(AUDIT_LOGS.SIGN_INS, { params });
      return data;
    },
    signInStats: async (range: SignInStatsRange): Promise<SignInStats> => {
      const { data } = await client.get<SignInStats>(AUDIT_LOGS.SIGN_IN_STATS, {
        params: { range },
      });
      return data;
    },
    activityStats: async (days: ActivityStatsDays): Promise<ActivityStats> => {
      const { data } = await client.get<ActivityStats>(ACTIVITY_STATS, { params: { days } });
      return data;
    },
    purge: async (input: PurgeAuditLogsInput): Promise<{ deletedCount: number }> => {
      const { data } = await client.post<{ deletedCount: number }>(AUDIT_LOGS.PURGE, input);
      return data;
    },
  };
}

export type AuditLogsApi = ReturnType<typeof createAuditLogsApi>;

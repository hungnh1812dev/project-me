import { API_ENDPOINTS } from '@config/Api.endpoints';
import type { AxiosInstance } from 'axios';

const { AUDIT_LOGS } = API_ENDPOINTS;

/** Rows per page of the owner's log (API default 20, max 100). */
export const AUDIT_LOGS_PAGE_SIZE = 20;

/** Who did it, as `GET /audit-logs` words it (SA-2). */
export type AuditLogActor =
  | { type: 'account'; displayName: string; roleName: string }
  | { type: 'deleted_account' }
  | { type: 'unknown_email' }
  | { type: 'anonymous' }
  | { type: 'api_token'; name: string | null }
  | { type: 'system' };

/** Request ids are 1 to 128 of these characters; the API answers 400 for anything else (SA-14). */
export const AUDIT_REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

/** An IP hash is 64 lower-case hex characters; the API answers 400 for anything else (SA-14). */
export const AUDIT_IP_HASH_PATTERN = /^[0-9a-f]{64}$/;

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
  ip: string | null;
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
  reviewerOnly?: true;
  origin?: string;
  authMethod?: string;
  failuresOnly?: true;
  requestId?: string;
  ipHash?: string;
  accountId?: string;
}

/** Body of `POST /audit-logs/purge`: the ISO range to delete and the owner's re-authentication. */
export interface PurgeAuditLogsInput {
  from: string;
  to: string;
  password: string;
  code: string;
}

export function createAuditLogsApi(client: AxiosInstance) {
  return {
    list: async (params: AuditLogListParams): Promise<AuditLogsPage> => {
      const { data } = await client.get<AuditLogsPage>(AUDIT_LOGS.LIST, { params });
      return data;
    },
    purge: async (input: PurgeAuditLogsInput): Promise<{ deletedCount: number }> => {
      const { data } = await client.post<{ deletedCount: number }>(AUDIT_LOGS.PURGE, input);
      return data;
    },
  };
}

export type AuditLogsApi = ReturnType<typeof createAuditLogsApi>;

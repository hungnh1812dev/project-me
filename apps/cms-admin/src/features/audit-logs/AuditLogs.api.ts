import { API_ENDPOINTS } from '@configs/Api.endpoints';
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

/** One row of `GET /audit-logs`. `metadata` is shown as stored: field names and fixed values only. */
export interface AuditLogRow {
  id: string;
  createdAt: string;
  action: string;
  actor: AuditLogActor;
  subject: string | null;
  targetId: string | null;
  ip: string | null;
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
}

export function createAuditLogsApi(client: AxiosInstance) {
  return {
    list: async (params: AuditLogListParams): Promise<AuditLogsPage> => {
      const { data } = await client.get<AuditLogsPage>(AUDIT_LOGS.LIST, { params });
      return data;
    },
  };
}

export type AuditLogsApi = ReturnType<typeof createAuditLogsApi>;

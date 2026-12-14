import { Inject, Injectable } from '@nestjs/common';

import {
  CORE_TRANSACTION_RUNNER,
  type TransactionRunner,
  type UnitOfWork,
} from '../../../infrastructure/database/TransactionRunner.port';
import type { AuditActor } from '../domain/AuditActor.rules';
import type { AuditLogFilter, AuditLogRange } from '../domain/AuditLogQuery.rules';
import { AUDIT_ACTIONS } from '../domain/SecurityAudit.constants';
import { SecurityAuditService } from './SecurityAudit.service';

export const AUDIT_LOG_STORE = Symbol('AUDIT_LOG_STORE');

/** An audit row as stored, with the account and token its actor columns point to. */
export interface AuditLogRecord {
  readonly id: bigint;
  readonly createdAt: Date;
  readonly action: string;
  readonly actorType: 'account' | 'api_token' | 'system';
  readonly account: { readonly displayName: string; readonly roleName: string } | null;
  /** Name of the token in `metadata.tokenId`; null when the token no longer exists. */
  readonly tokenName: string | null;
  readonly subject: string | null;
  readonly targetId: string | null;
  readonly ip: string | null;
  readonly metadata: unknown;
}

export type AuditLogActorView =
  | { readonly type: 'account'; readonly displayName: string; readonly roleName: string }
  | { readonly type: 'deleted_account' }
  | { readonly type: 'api_token'; readonly name: string | null }
  | { readonly type: 'system' };

export interface AuditLogView {
  readonly id: string;
  readonly createdAt: Date;
  readonly action: string;
  readonly actor: AuditLogActorView;
  readonly subject: string | null;
  readonly targetId: string | null;
  readonly ip: string | null;
  readonly metadata: unknown;
}

export interface AuditLogPage {
  readonly data: readonly AuditLogView[];
  readonly meta: {
    readonly page: number;
    readonly pageSize: number;
    readonly total: number;
    /** `created_at` of the oldest stored row, whatever the filters; null when empty. */
    readonly oldestAt: Date | null;
  };
}

/** Reads and range deletes of audit rows: the only place a row leaves the table besides retention. */
export interface AuditLogStore {
  /** Rows newest first (`created_at desc, id desc`), filters ANDed, with the total of the filter. */
  findPage(filter: AuditLogFilter): Promise<{ rows: readonly AuditLogRecord[]; total: number }>;
  oldestCreatedAt(): Promise<Date | null>;
  countInRange(range: AuditLogRange): Promise<number>;
  deleteRange(unit: UnitOfWork, range: AuditLogRange): Promise<number>;
}

function actorViewOf(record: AuditLogRecord): AuditLogActorView {
  switch (record.actorType) {
    case 'system':
      return { type: 'system' };
    case 'api_token':
      return { type: 'api_token', name: record.tokenName };
    case 'account':
      return record.account === null
        ? { type: 'deleted_account' }
        : { type: 'account', ...record.account };
  }
}

function viewOf(record: AuditLogRecord): AuditLogView {
  return {
    id: record.id.toString(),
    createdAt: record.createdAt,
    action: record.action,
    actor: actorViewOf(record),
    subject: record.subject,
    targetId: record.targetId,
    ip: record.ip,
    metadata: record.metadata,
  };
}

/** SA-2 read and SA-6 purge of the audit log. Owner checks and re-authentication belong to the route. */
@Injectable()
export class AuditLogsService {
  constructor(
    @Inject(AUDIT_LOG_STORE) private readonly store: AuditLogStore,
    @Inject(CORE_TRANSACTION_RUNNER) private readonly transactions: TransactionRunner,
    private readonly audit: SecurityAuditService,
  ) {}

  async listPage(filter: AuditLogFilter): Promise<AuditLogPage> {
    const [{ rows, total }, oldestAt] = await Promise.all([
      this.store.findPage(filter),
      this.store.oldestCreatedAt(),
    ]);
    return {
      data: rows.map(viewOf),
      meta: { page: filter.page, pageSize: filter.pageSize, total, oldestAt },
    };
  }

  countInRange(range: AuditLogRange): Promise<number> {
    return this.store.countInRange(range);
  }

  /**
   * Deletes the rows of `range`, then writes `audit_log.purged` in the same
   * transaction: the new row comes after the delete, so it is never deleted.
   */
  purgeRange(
    actor: AuditActor,
    range: AuditLogRange,
    meta: { readonly ip?: string | null | undefined },
  ): Promise<{ deletedCount: number }> {
    return this.transactions.run(async (unit) => {
      const deletedCount = await this.store.deleteRange(unit, range);
      await this.audit.record(unit, {
        actor,
        action: AUDIT_ACTIONS.AUDIT_LOG_PURGED,
        metadata: {
          from: range.from.toISOString(),
          to: range.to.toISOString(),
          deletedCount,
        },
        ip: meta.ip,
      });
      return { deletedCount };
    });
  }
}

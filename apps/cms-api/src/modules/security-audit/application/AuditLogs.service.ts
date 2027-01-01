import { Inject, Injectable } from '@nestjs/common';

import { MS_PER_DAY } from '../../../common/constants/Time.constants';
import { type IAppConfig } from '../../../config/AppConfig.setup';
import { APP_CONFIG } from '../../../config/Config.constants';
import {
  CORE_TRANSACTION_RUNNER,
  type TransactionRunner,
  type UnitOfWork,
} from '../../../infrastructure/database/TransactionRunner.port';
import type { AuditActor } from '../domain/AuditActor.rules';
import type {
  AuditLogFilter,
  AuditLogRange,
  SignInSummaryFilter,
} from '../domain/AuditLogQuery.rules';
import { AUDIT_ACTIONS, AUDIT_LOG_RETENTION_BATCH_SIZE } from '../domain/SecurityAudit.constants';
import { ActivityStatsService } from './ActivityStats.service';
import {
  summaryActorOf,
  viewOf,
  type AuditLogRecord,
  type AuditLogView,
  type SignInSummaryEntry,
  type SignInSummaryRecord,
} from './AuditLogView.mapper';
import { SecurityAuditService } from './SecurityAudit.service';
import { SignInStatsService } from './SignInStats.service';

export const AUDIT_LOG_STORE = Symbol('AUDIT_LOG_STORE');

export type {
  AuditLogActorView,
  AuditLogRecord,
  AuditLogView,
  SignInSummaryEntry,
  SignInSummaryRecord,
} from './AuditLogView.mapper';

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

export interface SignInSummaryPage {
  readonly data: readonly SignInSummaryEntry[];
  readonly meta: { readonly page: number; readonly pageSize: number; readonly total: number };
}

/** Reads and range deletes of audit rows: the only place a row leaves the table besides retention. */
export interface AuditLogStore {
  /** Rows newest first (`created_at desc, id desc`), filters ANDed, with the total of the filter. */
  findPage(filter: AuditLogFilter): Promise<{ rows: readonly AuditLogRecord[]; total: number }>;
  /** One record per sign-in identity, most failures first, then latest attempt; reviewer accounts left out. */
  findSignInSummaryPage(
    filter: SignInSummaryFilter,
  ): Promise<{ rows: readonly SignInSummaryRecord[]; total: number }>;
  oldestCreatedAt(): Promise<Date | null>;
  countInRange(range: AuditLogRange): Promise<number>;
  deleteRange(unit: UnitOfWork, range: AuditLogRange): Promise<number>;
  /** Deletes up to `limit` rows older than `cutoff` in one statement; returns how many went. */
  deleteExpiredBatch(cutoff: Date, limit: number): Promise<number>;
}

/** SA-2 read and SA-6 purge of the audit log. Owner checks and re-authentication belong to the route. */
@Injectable()
export class AuditLogsService {
  constructor(
    @Inject(AUDIT_LOG_STORE) private readonly store: AuditLogStore,
    @Inject(CORE_TRANSACTION_RUNNER) private readonly transactions: TransactionRunner,
    private readonly audit: SecurityAuditService,
    @Inject(APP_CONFIG) private readonly config: IAppConfig,
    private readonly activityStats: ActivityStatsService,
    private readonly signInStats: SignInStatsService,
  ) {}

  /** Counts kept in memory no longer match the rows once some were deleted. */
  private dropKeptCounts(): void {
    this.activityStats.dropCached();
    this.signInStats.dropCached();
  }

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

  /** SA-12: counts are read from the rows at request time, never stored. */
  async signInSummaryPage(filter: SignInSummaryFilter): Promise<SignInSummaryPage> {
    const { rows, total } = await this.store.findSignInSummaryPage(filter);
    return {
      data: rows.map(({ account, emailHmac, ...counts }) => ({
        actor: summaryActorOf({ account, emailHmac, ...counts }),
        accountId: account?.documentId ?? null,
        ...counts,
      })),
      meta: { page: filter.page, pageSize: filter.pageSize, total },
    };
  }

  countInRange(range: AuditLogRange): Promise<number> {
    return this.store.countInRange(range);
  }

  /**
   * Deletes the rows of `range`, then writes `audit_log.purged` in the same
   * transaction: the new row comes after the delete, so it is never deleted.
   */
  purgeRange(actor: AuditActor, range: AuditLogRange): Promise<{ deletedCount: number }> {
    return this.transactions.run(async (unit) => {
      unit.afterCommit(() => this.dropKeptCounts());
      const deletedCount = await this.store.deleteRange(unit, range);
      await this.audit.record(unit, {
        actor,
        action: AUDIT_ACTIONS.AUDIT_LOG_PURGED,
        metadata: {
          from: range.from.toISOString(),
          to: range.to.toISOString(),
          deletedCount,
        },
      });
      return { deletedCount };
    });
  }

  /**
   * SA-5: deletes rows older than the retention in batches, then records one
   * standalone `audit_log.retention_purged` row when any row went. Each batch
   * is one statement that skips locked rows, so replicas never delete a row twice.
   */
  async purgeExpired(now: Date): Promise<number> {
    const { retentionDays } = this.config.auditLog;
    const cutoff = new Date(now.getTime() - retentionDays * MS_PER_DAY);
    let deletedCount = 0;
    let batchCount: number;
    do {
      batchCount = await this.store.deleteExpiredBatch(cutoff, AUDIT_LOG_RETENTION_BATCH_SIZE);
      deletedCount += batchCount;
      if (batchCount > 0) this.dropKeptCounts();
    } while (batchCount >= AUDIT_LOG_RETENTION_BATCH_SIZE);
    if (deletedCount > 0) {
      await this.audit.recordStandalone({
        actor: { type: 'system' },
        action: AUDIT_ACTIONS.AUDIT_LOG_RETENTION_PURGED,
        metadata: { retentionDays, deletedCount },
      });
    }
    return deletedCount;
  }
}

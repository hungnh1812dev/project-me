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
import {
  ANONYMOUS_ACTOR_ACTIONS,
  AUDIT_ACTIONS,
  AUDIT_AUTH_METHODS,
  AUDIT_LOG_RETENTION_BATCH_SIZE,
  LOGIN_FAILURE_REASONS,
  UNKNOWN_EMAIL_HASH_PREFIX_LENGTH,
} from '../domain/SecurityAudit.constants';
import { browserOf, type Browser } from '../domain/UserAgent.rules';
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
  readonly requestId: string | null;
  readonly origin: string | null;
  readonly authMethod: string | null;
  readonly failureReason: string | null;
  readonly userAgent: string | null;
  readonly ipHash: string | null;
  readonly changes: unknown;
  readonly metadata: unknown;
}

export type AuditLogActorView =
  | { readonly type: 'account'; readonly displayName: string; readonly roleName: string }
  | { readonly type: 'deleted_account' }
  /** A failed sign-in for an email no account has: there never was an actor row. */
  | { readonly type: 'unknown_email'; readonly emailHashPrefix?: string }
  /** A caller with no account (a rejected owner setup): there never was an actor row. */
  | { readonly type: 'anonymous' }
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
  readonly requestId: string | null;
  readonly origin: string | null;
  readonly authMethod: string | null;
  readonly failureReason: string | null;
  readonly userAgent: string | null;
  readonly browser: Browser | null;
  readonly ipHash: string | null;
  readonly changes: unknown;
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

/** One sign-in identity of the summary as stored: an account, an unknown email hash, or neither (a deleted account). */
export interface SignInSummaryRecord {
  readonly account: { readonly displayName: string; readonly roleName: string } | null;
  readonly emailHmac: string | null;
  readonly successCount: number;
  readonly failureCount: number;
  readonly failuresByReason: Readonly<Record<string, number>>;
  readonly methods: readonly string[];
  readonly lastSucceededAt: Date | null;
  readonly lastFailedAt: Date | null;
  readonly lastOrigin: string | null;
}

export interface SignInSummaryEntry {
  readonly actor: AuditLogActorView;
  readonly successCount: number;
  readonly failureCount: number;
  readonly failuresByReason: Readonly<Record<string, number>>;
  readonly methods: readonly string[];
  readonly lastSucceededAt: Date | null;
  readonly lastFailedAt: Date | null;
  readonly lastOrigin: string | null;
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

function isUnknownEmailLogin(record: AuditLogRecord): boolean {
  if (record.action !== AUDIT_ACTIONS.AUTH_LOGIN_FAILED) return false;
  if (record.failureReason === LOGIN_FAILURE_REASONS.UNKNOWN_ACCOUNT) return true;
  const { metadata } = record;
  return (
    typeof metadata === 'object' &&
    metadata !== null &&
    (metadata as Record<string, unknown>).reason === LOGIN_FAILURE_REASONS.UNKNOWN_ACCOUNT
  );
}

function actorViewOf(record: AuditLogRecord): AuditLogActorView {
  switch (record.actorType) {
    case 'system':
      return { type: 'system' };
    case 'api_token':
      return { type: 'api_token', name: record.tokenName };
    case 'account':
      if (record.account !== null) return { type: 'account', ...record.account };
      if (isUnknownEmailLogin(record)) return { type: 'unknown_email' };
      if (ANONYMOUS_ACTOR_ACTIONS.some((action) => action === record.action)) {
        return { type: 'anonymous' };
      }
      return { type: 'deleted_account' };
  }
}

function metadataFieldOf(record: AuditLogRecord, field: string): string | null {
  const { metadata } = record;
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, unknown>)[field];
  return typeof value === 'string' ? value : null;
}

/** Second factor named in the metadata of an older row (`totp`, `email`). */
const OLD_SECOND_FACTOR_METHODS: Readonly<Record<string, string>> = {
  totp: AUDIT_AUTH_METHODS.PASSWORD_TOTP,
  email: AUDIT_AUTH_METHODS.PASSWORD_EMAIL_OTP,
};

/** SA-14: the column, else the metadata of an older row (`twoFactorMethod` on a success, `method` on a wrong code). */
function authMethodOf(record: AuditLogRecord): string | null {
  if (record.authMethod !== null) return record.authMethod;
  switch (record.action) {
    case AUDIT_ACTIONS.AUTH_LOGIN_SUCCEEDED: {
      const factor = metadataFieldOf(record, 'twoFactorMethod');
      return factor === null
        ? AUDIT_AUTH_METHODS.PASSWORD
        : (OLD_SECOND_FACTOR_METHODS[factor] ?? null);
    }
    case AUDIT_ACTIONS.TWO_FACTOR_VERIFY_FAILED: {
      const factor = metadataFieldOf(record, 'method');
      return factor === null ? null : (OLD_SECOND_FACTOR_METHODS[factor] ?? null);
    }
    case AUDIT_ACTIONS.AUTH_LOGIN_FAILED:
      return AUDIT_AUTH_METHODS.PASSWORD;
    default:
      return null;
  }
}

function failureReasonOf(record: AuditLogRecord): string | null {
  return record.failureReason ?? metadataFieldOf(record, 'reason');
}

function summaryActorOf(record: SignInSummaryRecord): AuditLogActorView {
  if (record.account !== null) return { type: 'account', ...record.account };
  if (record.emailHmac !== null) {
    return {
      type: 'unknown_email',
      emailHashPrefix: record.emailHmac.slice(0, UNKNOWN_EMAIL_HASH_PREFIX_LENGTH),
    };
  }
  return { type: 'deleted_account' };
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
    requestId: record.requestId,
    origin: record.origin,
    authMethod: authMethodOf(record),
    failureReason: failureReasonOf(record),
    userAgent: record.userAgent,
    browser: browserOf(record.userAgent),
    ipHash: record.ipHash,
    changes: record.changes,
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
    @Inject(APP_CONFIG) private readonly config: IAppConfig,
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

  /** SA-12: counts are read from the rows at request time, never stored. */
  async signInSummaryPage(filter: SignInSummaryFilter): Promise<SignInSummaryPage> {
    const { rows, total } = await this.store.findSignInSummaryPage(filter);
    return {
      data: rows.map(({ account, emailHmac, ...counts }) => ({
        actor: summaryActorOf({ account, emailHmac, ...counts }),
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

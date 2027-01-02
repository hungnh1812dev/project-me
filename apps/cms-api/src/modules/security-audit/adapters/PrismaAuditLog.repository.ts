import { Inject, Injectable } from '@nestjs/common';

import { Prisma, type AuditActorType } from '../../../generated/prisma/client';
import { PrismaService } from '../../../infrastructure/database/Prisma.service';
import { PrismaClient } from '../../../infrastructure/database/PrismaClient.adapter';
import { prismaTxOf } from '../../../infrastructure/database/PrismaTransactionRunner.adapter';
import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';
import type {
  ActivityCount,
  ActivityCountQuery,
  ActivityStatsStore,
} from '../application/ActivityStats.service';
import type { AuditLogStore } from '../application/AuditLogs.service';
import type { AuditLogRecord, SignInSummaryRecord } from '../application/AuditLogView.mapper';
import type { AuditLogWriter } from '../application/SecurityAudit.service';
import type {
  SignInPeaks,
  SignInSignals,
  SignInStatsStore,
} from '../application/SignInStats.service';
import type {
  AuditActor,
  AuditEntry,
  AuditMetadataValue,
  AuditRowContext,
} from '../domain/AuditActor.rules';
import {
  AUDIT_FAILURE_ACTIONS,
  REVIEWER_ACTIVITY_ACTIONS,
  REVIEWER_SESSION_METADATA_ACTIONS,
  type AuditLogFilter,
  type AuditLogRange,
  type SignInSummaryFilter,
} from '../domain/AuditLogQuery.rules';
import { AUDIT_ACTIONS } from '../domain/SecurityAudit.constants';
import { findActivityCounts } from './PrismaActivityStats.query';
import { findSignInBuckets, findSignInPeaks, findSignInSignals } from './PrismaSignInStats.query';
import { findSignInSummaryPage } from './PrismaSignInSummary.query';

/** Anything that can insert an audit row: a transaction or the client. */
type AuditWriter = Pick<Prisma.TransactionClient, 'auditLog'>;

const ACTOR_TYPE: Readonly<Record<AuditActor['type'], AuditActorType>> = {
  account: 'account',
  api_token: 'api_token',
  system: 'system',
};

function actorIdOf(actor: AuditActor): number | null {
  return actor.type === 'system' ? null : actor.accountId;
}

function metadataOf(entry: AuditEntry): Prisma.InputJsonObject {
  const metadata: Record<string, AuditMetadataValue> = {
    ...(entry.metadata ?? {}),
  };
  if (entry.actor.type === 'api_token') metadata.tokenId = entry.actor.tokenId;
  return metadata;
}

function whereOf(filter: AuditLogFilter): Prisma.AuditLogWhereInput {
  const and: Prisma.AuditLogWhereInput[] = [];
  if (filter.from !== undefined) and.push({ createdAt: { gte: filter.from } });
  if (filter.to !== undefined) and.push({ createdAt: { lte: filter.to } });
  if (filter.action !== undefined) and.push({ action: filter.action });
  if (filter.actorType !== undefined) and.push({ actorType: filter.actorType });
  if (filter.reviewerOnly) and.push({ action: { in: [...REVIEWER_ACTIVITY_ACTIONS] } });
  if (filter.reviewerSessionId !== undefined) {
    and.push({
      OR: [
        {
          action: { in: [...REVIEWER_SESSION_METADATA_ACTIONS] },
          metadata: { path: ['reviewerSessionId'], equals: filter.reviewerSessionId },
        },
        { action: AUDIT_ACTIONS.REVIEWER_SESSION_CREATED, targetId: filter.reviewerSessionId },
      ],
    });
  }
  if (filter.origin !== undefined) and.push({ origin: filter.origin });
  if (filter.authMethod !== undefined) and.push({ authMethod: filter.authMethod });
  if (filter.failuresOnly) {
    and.push({
      OR: [{ failureReason: { not: null } }, { action: { in: [...AUDIT_FAILURE_ACTIONS] } }],
    });
  }
  if (filter.requestId !== undefined) and.push({ requestId: filter.requestId });
  if (filter.ipHash !== undefined) and.push({ ipHash: filter.ipHash });
  if (filter.accountId !== undefined) {
    and.push({
      OR: [{ actor: { documentId: filter.accountId } }, { targetId: filter.accountId }],
    });
  }
  return { AND: and };
}

function rangeWhereOf(range: AuditLogRange): Prisma.AuditLogWhereInput {
  return { createdAt: { gte: range.from, lte: range.to } };
}

function tokenIdOf(metadata: unknown): number | null {
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) return null;
  const { tokenId } = metadata as Record<string, unknown>;
  return typeof tokenId === 'number' ? tokenId : null;
}

/**
 * Inserts audit rows and reads or range-deletes them for the owner page. Also built by hand for CLIs that run without Nest
 * (`owner:reset-2fa`). Never opens a transaction: the row joins the caller's
 * unit so it commits or rolls back with the change it records (D15), or uses
 * the client for `writeStandalone`.
 */
@Injectable()
export class PrismaAuditLogRepository
  implements AuditLogWriter, AuditLogStore, ActivityStatsStore, SignInStatsStore
{
  constructor(@Inject(PrismaService) private readonly prisma: PrismaClient) {}

  write(unit: UnitOfWork, entry: AuditEntry, context: AuditRowContext): Promise<void> {
    return this.insert(prismaTxOf(unit), entry, context);
  }

  writeStandalone(entry: AuditEntry, context: AuditRowContext): Promise<void> {
    return this.insert(this.prisma, entry, context);
  }

  async findPage(
    filter: AuditLogFilter,
  ): Promise<{ rows: readonly AuditLogRecord[]; total: number }> {
    const where = whereOf(filter);
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (filter.page - 1) * filter.pageSize,
        take: filter.pageSize,
        include: { actor: { select: { displayName: true, role: { select: { name: true } } } } },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    const tokenIds = rows.flatMap((row) => tokenIdOf(row.metadata) ?? []);
    const tokens =
      tokenIds.length === 0
        ? []
        : await this.prisma.apiToken.findMany({
            where: { id: { in: tokenIds } },
            select: { id: true, name: true },
          });
    const tokenNames = new Map(tokens.map((token) => [token.id, token.name]));
    return {
      rows: rows.map((row) => {
        const tokenId = tokenIdOf(row.metadata);
        return {
          id: row.id,
          createdAt: row.createdAt,
          action: row.action,
          actorType: row.actorType,
          account:
            row.actor === null
              ? null
              : { displayName: row.actor.displayName, roleName: row.actor.role.name },
          tokenName: tokenId === null ? null : (tokenNames.get(tokenId) ?? null),
          subject: row.subject,
          targetId: row.targetId,
          requestId: row.requestId,
          origin: row.origin,
          authMethod: row.authMethod,
          failureReason: row.failureReason,
          userAgent: row.userAgent,
          ipHash: row.ipHash,
          changes: row.changes,
          metadata: row.metadata,
        };
      }),
      total,
    };
  }

  findSignInSummaryPage(
    filter: SignInSummaryFilter,
  ): Promise<{ rows: readonly SignInSummaryRecord[]; total: number }> {
    return findSignInSummaryPage(this.prisma, filter);
  }

  findActivityCounts(query: ActivityCountQuery): Promise<readonly ActivityCount[]> {
    return findActivityCounts(this.prisma, query);
  }

  findSignInBuckets(query: Parameters<SignInStatsStore['findSignInBuckets']>[0]) {
    return findSignInBuckets(this.prisma, query);
  }

  findSignInSignals(from: Date): Promise<SignInSignals> {
    return findSignInSignals(this.prisma, from);
  }

  findSignInPeaks(from: Date): Promise<SignInPeaks> {
    return findSignInPeaks(this.prisma, from);
  }

  async oldestCreatedAt(): Promise<Date | null> {
    const oldest = await this.prisma.auditLog.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });
    return oldest?.createdAt ?? null;
  }

  countInRange(range: AuditLogRange): Promise<number> {
    return this.prisma.auditLog.count({ where: rangeWhereOf(range) });
  }

  async deleteRange(unit: UnitOfWork, range: AuditLogRange): Promise<number> {
    const { count } = await prismaTxOf(unit).auditLog.deleteMany({ where: rangeWhereOf(range) });
    return count;
  }

  /**
   * One statement per batch. `FOR UPDATE SKIP LOCKED` lets replicas sweeping at
   * once take different rows, so no row is deleted or counted twice.
   */
  deleteExpiredBatch(cutoff: Date, limit: number): Promise<number> {
    return this.prisma.$executeRaw`
      DELETE FROM audit_logs
      WHERE id IN (
        SELECT id FROM audit_logs
        WHERE created_at < ${cutoff}
        ORDER BY id
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )`;
  }

  private async insert(
    writer: AuditWriter,
    entry: AuditEntry,
    context: AuditRowContext,
  ): Promise<void> {
    await writer.auditLog.create({
      data: {
        actorId: actorIdOf(entry.actor),
        actorType: ACTOR_TYPE[entry.actor.type],
        action: entry.action,
        subject: entry.subject ?? null,
        targetId: entry.targetId ?? null,
        metadata: metadataOf(entry),
        ip: null,
        requestId: context.requestId,
        origin: context.origin,
        userAgent: context.userAgent,
        ipHash: context.ipHash,
        authMethod: entry.authMethod ?? null,
        failureReason: entry.failureReason ?? null,
        changes:
          entry.changes === undefined
            ? Prisma.DbNull
            : entry.changes.map((change) => ({ ...change })),
      },
    });
  }
}

import { Inject, Injectable } from '@nestjs/common';

import { Prisma, type AuditActorType } from '../../../generated/prisma/client';
import { PrismaService } from '../../../infrastructure/database/Prisma.service';
import { PrismaClient } from '../../../infrastructure/database/PrismaClient.adapter';
import { prismaTxOf } from '../../../infrastructure/database/PrismaTransactionRunner.adapter';
import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';
import type {
  AuditLogRecord,
  AuditLogStore,
  SignInSummaryRecord,
} from '../application/AuditLogs.service';
import type { AuditLogWriter } from '../application/SecurityAudit.service';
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
import {
  AUDIT_ACTIONS,
  AUDIT_AUTH_METHODS,
  UNKNOWN_FAILURE_REASON,
} from '../domain/SecurityAudit.constants';

/** Rows the sign-in summary counts (SA-12). */
const SIGN_IN_ACTIONS = [
  AUDIT_ACTIONS.AUTH_LOGIN_SUCCEEDED,
  AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
  AUDIT_ACTIONS.TWO_FACTOR_VERIFY_FAILED,
] as const;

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

/** Sign-in events of the summary with the identity, the method and the reason worked out per row (SA-12). */
function signInEventsSql(filter: SignInSummaryFilter): Prisma.Sql {
  const from =
    filter.from === undefined ? Prisma.empty : Prisma.sql`AND l.created_at >= ${filter.from}`;
  const to = filter.to === undefined ? Prisma.empty : Prisma.sql`AND l.created_at <= ${filter.to}`;
  return Prisma.sql`
    SELECT
      l.id,
      l.actor_id,
      l.metadata ->> 'emailHmac' AS email_hmac,
      CASE
        WHEN l.actor_id IS NOT NULL THEN 'a:' || l.actor_id::text
        WHEN l.metadata ->> 'emailHmac' IS NOT NULL THEN 'e:' || (l.metadata ->> 'emailHmac')
        ELSE 'deleted'
      END AS identity,
      l.action = ${AUDIT_ACTIONS.AUTH_LOGIN_SUCCEEDED}::text AS is_success,
      COALESCE(l.failure_reason, l.metadata ->> 'reason', ${UNKNOWN_FAILURE_REASON}::text) AS reason,
      COALESCE(
        l.auth_method,
        CASE l.metadata ->> 'twoFactorMethod'
          WHEN 'totp' THEN ${AUDIT_AUTH_METHODS.PASSWORD_TOTP}::text
          WHEN 'email' THEN ${AUDIT_AUTH_METHODS.PASSWORD_EMAIL_OTP}::text
          ELSE ${AUDIT_AUTH_METHODS.PASSWORD}::text
        END
      ) AS method,
      l.origin,
      l.created_at
    FROM audit_logs l
    WHERE l.action IN (${Prisma.join([...SIGN_IN_ACTIONS])})
      AND NOT EXISTS (SELECT 1 FROM reviewer_sessions rs WHERE rs.account_id = l.actor_id)
      ${from}
      ${to}`;
}

interface SignInSummaryRow {
  readonly actor_id: number | null;
  readonly email_hmac: string | null;
  readonly success_count: number;
  readonly failure_count: number;
  readonly failures_by_reason: Record<string, number> | null;
  readonly methods: string[] | null;
  readonly last_succeeded_at: Date | null;
  readonly last_failed_at: Date | null;
  readonly last_origin: string | null;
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
export class PrismaAuditLogRepository implements AuditLogWriter, AuditLogStore {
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
          ip: row.ip,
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

  async findSignInSummaryPage(
    filter: SignInSummaryFilter,
  ): Promise<{ rows: readonly SignInSummaryRecord[]; total: number }> {
    const events = signInEventsSql(filter);
    const summary = Prisma.sql`
      WITH events AS (${events}),
      reasons AS (
        SELECT identity, reason, count(*)::int AS n
        FROM events WHERE NOT is_success GROUP BY identity, reason
      ),
      reason_counts AS (
        SELECT identity, jsonb_object_agg(reason, n) AS failures_by_reason
        FROM reasons GROUP BY identity
      ),
      summary AS (
        SELECT
          identity,
          max(actor_id) AS actor_id,
          max(email_hmac) AS email_hmac,
          (count(*) FILTER (WHERE is_success))::int AS success_count,
          (count(*) FILTER (WHERE NOT is_success))::int AS failure_count,
          array_agg(DISTINCT method) FILTER (WHERE is_success AND method IS NOT NULL) AS methods,
          max(created_at) FILTER (WHERE is_success) AS last_succeeded_at,
          max(created_at) FILTER (WHERE NOT is_success) AS last_failed_at,
          max(created_at) AS last_attempt_at,
          (array_agg(origin ORDER BY created_at DESC, id DESC))[1] AS last_origin
        FROM events GROUP BY identity
      )`;
    const [rows, totals] = await Promise.all([
      this.prisma.$queryRaw<SignInSummaryRow[]>`
        ${summary}
        SELECT s.*, c.failures_by_reason
        FROM summary s LEFT JOIN reason_counts c USING (identity)
        ORDER BY s.failure_count DESC, s.last_attempt_at DESC, s.identity
        LIMIT ${filter.pageSize} OFFSET ${(filter.page - 1) * filter.pageSize}`,
      this.prisma.$queryRaw<{ total: number }[]>`
        WITH events AS (${events}) SELECT count(DISTINCT identity)::int AS total FROM events`,
    ]);
    const accountIds = rows.flatMap((row) => row.actor_id ?? []);
    const accounts =
      accountIds.length === 0
        ? []
        : await this.prisma.account.findMany({
            where: { id: { in: accountIds } },
            select: { id: true, displayName: true, role: { select: { name: true } } },
          });
    const accountById = new Map(accounts.map((account) => [account.id, account]));
    return {
      rows: rows.map((row) => {
        const account = row.actor_id === null ? undefined : accountById.get(row.actor_id);
        return {
          account:
            account === undefined
              ? null
              : { displayName: account.displayName, roleName: account.role.name },
          emailHmac: row.email_hmac,
          successCount: row.success_count,
          failureCount: row.failure_count,
          failuresByReason: row.failures_by_reason ?? {},
          methods: row.methods ?? [],
          lastSucceededAt: row.last_succeeded_at,
          lastFailedAt: row.last_failed_at,
          lastOrigin: row.last_origin,
        };
      }),
      total: totals[0]?.total ?? 0,
    };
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

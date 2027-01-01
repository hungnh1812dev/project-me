import { Injectable } from '@nestjs/common';

import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../infrastructure/database/Prisma.service';
import { prismaTxOf } from '../../../infrastructure/database/PrismaTransactionRunner.adapter';
import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';
import type {
  EndedReviewerSession,
  NewReviewerSession,
  ReviewerPassRecord,
  ReviewerRepository,
  ReviewerSessionRecordPage,
} from '../application/Reviewer.port';
import {
  REVIEWER_END_REASONS,
  REVIEWER_IDLE_TIMEOUT_MS,
  REVIEWER_SEAT_RELEASE_DELAY_MS,
} from '../domain/Reviewer.constants';
import type { ReviewerSeatSession } from '../domain/ReviewerAdmission.rules';

/** `app_settings.key` holding the owner's reviewer toggle (value: boolean). */
const REVIEWER_ENABLED_SETTING_KEY = 'reviewer.enabled';

/** Postgres advisory lock serialising session creation (seat counts). */
const REVIEWER_SESSION_LOCK = 1_700_031_001;

/** Open sessions matching `condition`, row-locked so a concurrent end waits and no end is reported twice. */
function lockOpenSessions(
  tx: Prisma.TransactionClient,
  condition: Prisma.Sql,
): Promise<EndedReviewerSession[]> {
  return tx.$queryRaw<EndedReviewerSession[]>`
    SELECT accounts.document_id::text AS "accountDocumentId", sessions.account_id AS "accountId"
    FROM reviewer_sessions sessions JOIN accounts ON accounts.id = sessions.account_id
    WHERE sessions.ended_at IS NULL ${condition}
    ORDER BY sessions.id
    FOR UPDATE OF sessions`;
}

/** Reviewer settings and visitor sessions in the core database. */
@Injectable()
export class PrismaReviewerRepository implements ReviewerRepository {
  constructor(private readonly prisma: PrismaService) {}

  async isEnabled(): Promise<boolean> {
    const row = await this.prisma.appSetting.findUnique({
      where: { key: REVIEWER_ENABLED_SETTING_KEY },
      select: { value: true },
    });
    return row?.value === true;
  }

  async isEnabledSharedLock(unit: UnitOfWork): Promise<boolean> {
    const rows = await prismaTxOf(unit).$queryRaw<{ value: unknown }[]>`
      SELECT value FROM app_settings
      WHERE key = ${REVIEWER_ENABLED_SETTING_KEY} FOR SHARE`;
    return rows[0]?.value === true;
  }

  async saveEnabled(unit: UnitOfWork, enabled: boolean, updatedByAccountId: number): Promise<void> {
    const by = { connect: { id: updatedByAccountId } };
    await prismaTxOf(unit).appSetting.upsert({
      where: { key: REVIEWER_ENABLED_SETTING_KEY },
      create: {
        key: REVIEWER_ENABLED_SETTING_KEY,
        value: enabled,
        createdBy: by,
        updatedBy: by,
      },
      update: { value: enabled, updatedBy: by },
    });
  }

  async lockSessionCreation(unit: UnitOfWork): Promise<void> {
    await prismaTxOf(unit).$executeRaw`SELECT pg_advisory_xact_lock(${REVIEWER_SESSION_LOCK})`;
  }

  async findSeatCandidates(nowMs: number, unit: UnitOfWork): Promise<ReviewerSeatSession[]> {
    return seatCandidatesAt(prismaTxOf(unit), nowMs);
  }

  async endSessions(
    unit: UnitOfWork,
    sessionIds: readonly number[],
    endedAt: Date,
  ): Promise<readonly EndedReviewerSession[]> {
    const tx = prismaTxOf(unit);
    const open = await lockOpenSessions(
      tx,
      Prisma.sql`AND sessions.id IN (${Prisma.join([...sessionIds])})`,
    );
    await tx.reviewerSession.updateMany({
      where: { id: { in: [...sessionIds] }, endedAt: null },
      data: { endedAt },
    });
    return open;
  }

  async releaseSeats(unit: UnitOfWork, sessionIds: readonly number[], at: Date): Promise<void> {
    await prismaTxOf(unit).reviewerSession.updateMany({
      where: { id: { in: [...sessionIds] }, seatReleasedAt: null },
      data: { seatReleasedAt: at },
    });
  }

  async releaseAllSeats(unit: UnitOfWork, at: Date): Promise<readonly EndedReviewerSession[]> {
    const tx = prismaTxOf(unit);
    const open = await lockOpenSessions(tx, Prisma.empty);
    await tx.reviewerSession.updateMany({
      where: { endedAt: null },
      data: { endedAt: at },
    });
    await tx.reviewerSession.updateMany({
      where: { seatReleasedAt: null },
      data: { seatReleasedAt: at },
    });
    return open;
  }

  async addSession(unit: UnitOfWork, session: NewReviewerSession): Promise<void> {
    await prismaTxOf(unit).reviewerSession.create({
      data: {
        accountId: session.accountId,
        visitorRole: session.visitorRole,
        noteHtml: session.noteHtml,
        ipHmac: session.ipHmac,
        uaHmac: session.uaHmac,
        reviewerKey: session.reviewerKey,
        passHash: session.passHash,
        userAgent: session.userAgent,
        expiresAt: session.expiresAt,
        createdAt: session.createdAt,
        lastActiveAt: session.createdAt,
      },
    });
  }

  async findSessionByPassHash(passHash: string): Promise<ReviewerPassRecord | null> {
    const row = await this.prisma.reviewerSession.findUnique({
      where: { passHash },
      select: {
        id: true,
        reviewerKey: true,
        ipHmac: true,
        uaHmac: true,
        endedAt: true,
        endReason: true,
        lastActiveAt: true,
        expiresAt: true,
        account: {
          select: {
            id: true,
            documentId: true,
            tokenVersion: true,
            role: { select: { policyVersion: true } },
          },
        },
      },
    });
    if (row === null) return null;
    return {
      id: row.id,
      reviewerKey: row.reviewerKey,
      ipHmac: row.ipHmac,
      uaHmac: row.uaHmac,
      endedAt: row.endedAt,
      endReason: row.endReason,
      lastActiveAt: row.lastActiveAt,
      expiresAt: row.expiresAt,
      accountId: row.account.id,
      accountDocumentId: row.account.documentId,
      accountTokenVersion: row.account.tokenVersion,
      policyVersion: row.account.role.policyVersion,
    };
  }

  async touchOpenSession(sessionId: number, nowMs: number): Promise<boolean> {
    const { count } = await this.prisma.reviewerSession.updateMany({
      where: {
        id: sessionId,
        endedAt: null,
        lastActiveAt: { gt: new Date(nowMs - REVIEWER_IDLE_TIMEOUT_MS) },
      },
      data: { lastActiveAt: new Date(nowMs) },
    });
    return count === 1;
  }

  async endSessionIfIdle(
    unit: UnitOfWork,
    sessionId: number,
    nowMs: number,
  ): Promise<EndedReviewerSession | null> {
    const rows = await prismaTxOf(unit).$queryRaw<EndedReviewerSession[]>`
      WITH ended AS (
      UPDATE reviewer_sessions
      SET ended_at = last_active_at + ${REVIEWER_IDLE_TIMEOUT_MS}::double precision * interval '1 millisecond',
          end_reason = ${REVIEWER_END_REASONS.IDLE},
          updated_at = ${new Date(nowMs)}::timestamptz
      WHERE id = ${sessionId}
        AND ended_at IS NULL
        AND last_active_at + ${REVIEWER_IDLE_TIMEOUT_MS}::double precision * interval '1 millisecond' <= ${new Date(nowMs)}::timestamptz
        AND expires_at > last_active_at + ${REVIEWER_IDLE_TIMEOUT_MS}::double precision * interval '1 millisecond'
      RETURNING account_id
      )
      SELECT accounts.document_id::text AS "accountDocumentId", ended.account_id AS "accountId"
      FROM ended JOIN accounts ON accounts.id = ended.account_id`;
    return rows[0] ?? null;
  }

  async findIdleSessionIds(nowMs: number, limit: number): Promise<number[]> {
    const rows = await this.prisma.reviewerSession.findMany({
      where: {
        endedAt: null,
        lastActiveAt: { lte: new Date(nowMs - REVIEWER_IDLE_TIMEOUT_MS) },
        expiresAt: { gt: new Date(nowMs) },
      },
      orderBy: { lastActiveAt: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async listSessions(
    page: number,
    pageSize: number,
    nowMs: number,
  ): Promise<ReviewerSessionRecordPage> {
    const [total, rows, seatCandidates] = await Promise.all([
      this.prisma.reviewerSession.count(),
      this.prisma.reviewerSession.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          visitorRole: true,
          purposeTags: true,
          notes: true,
          noteHtml: true,
          userAgent: true,
          createdAt: true,
          expiresAt: true,
          endedAt: true,
          endReason: true,
          seatReleasedAt: true,
          lastActiveAt: true,
          account: { select: { documentId: true } },
        },
      }),
      seatCandidatesAt(this.prisma, nowMs),
    ]);
    return {
      total,
      seatCandidates,
      rows: rows.map((row) => ({
        visitorRole: row.visitorRole,
        purposeTags: Array.isArray(row.purposeTags)
          ? row.purposeTags.filter((tag): tag is string => typeof tag === 'string')
          : [],
        notes: row.notes,
        noteHtml: row.noteHtml,
        userAgent: row.userAgent,
        createdAt: row.createdAt,
        expiresAt: row.expiresAt,
        endedAt: row.endedAt,
        endReason: row.endReason,
        seatReleasedAt: row.seatReleasedAt,
        lastActiveAt: row.lastActiveAt,
        accountDocumentId: row.account.documentId,
      })),
    };
  }
}

/** Sessions that may still hold a seat at `nowMs` (the rules decide exactly). */
function seatCandidatesAt(
  client: Pick<PrismaService, 'reviewerSession'>,
  nowMs: number,
): Promise<ReviewerSeatSession[]> {
  return client.reviewerSession.findMany({
    where: {
      OR: [
        {
          seatReleasedAt: null,
          endedAt: { gt: new Date(nowMs - REVIEWER_SEAT_RELEASE_DELAY_MS) },
        },
        {
          seatReleasedAt: null,
          endedAt: null,
          lastActiveAt: {
            gt: new Date(nowMs - REVIEWER_IDLE_TIMEOUT_MS),
          },
        },
      ],
    },
    select: {
      id: true,
      ipHmac: true,
      reviewerKey: true,
      endedAt: true,
      endReason: true,
      seatReleasedAt: true,
      lastActiveAt: true,
    },
  });
}

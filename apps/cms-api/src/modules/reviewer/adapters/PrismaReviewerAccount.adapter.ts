import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../../infrastructure/database/Prisma.service';
import { prismaTxOf } from '../../../infrastructure/database/PrismaTransactionRunner.adapter';
import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';
import { REVIEWER_ROLE_SLUG } from '../../access';
import type { CreatedReviewerAccount, ReviewerAccountGateway } from '../application/Reviewer.port';
import {
  REVIEWER_ACCESS_TOKEN_TTL_MS,
  REVIEWER_ACCOUNT,
  REVIEWER_SEAT_RELEASE_DELAY_MS,
} from '../domain/Reviewer.constants';

/** The `reviewer` role and its ephemeral accounts in the core database. */
@Injectable()
export class PrismaReviewerAccountAdapter implements ReviewerAccountGateway {
  constructor(private readonly prisma: PrismaService) {}

  async bumpRolePolicyVersion(unit: UnitOfWork): Promise<number> {
    const role = await prismaTxOf(unit).role.update({
      where: { slug: REVIEWER_ROLE_SLUG },
      data: { policyVersion: { increment: 1 } },
      select: { id: true },
    });
    return role.id;
  }

  async revokeAccountSessions(unit: UnitOfWork, accountId: number): Promise<void> {
    await prismaTxOf(unit).account.update({
      where: { id: accountId },
      data: { tokenVersion: { increment: 1 } },
    });
  }

  async revokeAllSessions(unit: UnitOfWork): Promise<number[]> {
    const rows = await prismaTxOf(unit).$queryRaw<{ id: number }[]>`
      UPDATE accounts SET token_version = token_version + 1, updated_at = now()
      WHERE role_slug = ${REVIEWER_ROLE_SLUG} RETURNING id`;
    return rows.map((row) => row.id);
  }

  async createAccount(unit: UnitOfWork, email: string): Promise<CreatedReviewerAccount> {
    const tx = prismaTxOf(unit);
    const role = await tx.role.findUniqueOrThrow({
      where: { slug: REVIEWER_ROLE_SLUG },
      select: { id: true, slug: true, policyVersion: true },
    });
    const account = await tx.account.create({
      data: {
        email,
        displayName: REVIEWER_ACCOUNT.DISPLAY_NAME,
        status: 'active',
        role: { connect: { id_slug: { id: role.id, slug: role.slug } } },
      },
      select: { id: true, documentId: true, tokenVersion: true },
    });
    return { ...account, policyVersion: role.policyVersion };
  }

  async findExpiredAccountIds(nowMs: number, limit: number): Promise<number[]> {
    const rows = await this.prisma.account.findMany({
      where: {
        roleSlug: REVIEWER_ROLE_SLUG,
        reviewerSessions: {
          every: {
            OR: [
              // `not: null` keeps the SQL NULL of an open session from passing `every`.
              { endedAt: { not: null, lt: new Date(nowMs - REVIEWER_SEAT_RELEASE_DELAY_MS) } },
              {
                endedAt: null,
                expiresAt: { lt: new Date(nowMs) },
                lastActiveAt: {
                  lt: new Date(
                    nowMs - REVIEWER_ACCESS_TOKEN_TTL_MS - REVIEWER_SEAT_RELEASE_DELAY_MS,
                  ),
                },
              },
            ],
          },
        },
      },
      orderBy: { id: 'asc' },
      take: limit,
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async deleteAccounts(ids: readonly number[]): Promise<void> {
    await this.prisma.account.deleteMany({
      where: { id: { in: [...ids] }, roleSlug: REVIEWER_ROLE_SLUG },
    });
  }
}

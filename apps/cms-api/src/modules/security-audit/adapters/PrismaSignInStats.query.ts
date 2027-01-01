import { Prisma } from '../../../generated/prisma/client';
import type { PrismaClient } from '../../../infrastructure/database/PrismaClient.adapter';
import type { SignInCounts, SignInPeaks, SignInSignals } from '../application/SignInStats.service';
import { AUDIT_ACTIONS, LOGIN_FAILURE_REASONS } from '../domain/SecurityAudit.constants';

const FAILED_ACTIONS = Prisma.join([
  AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
  AUDIT_ACTIONS.TWO_FACTOR_VERIFY_FAILED,
]);

/** One `auth.sign_in_blocked` row stands for `metadata.count` requests (SA-22). */
const BLOCKED_COUNT = Prisma.sql`
  CASE
    WHEN action = ${AUDIT_ACTIONS.AUTH_SIGN_IN_BLOCKED}::text
      AND jsonb_typeof(metadata -> 'count') = 'number'
      THEN (metadata ->> 'count')::float8
    ELSE 0
  END`;

export function findSignInBuckets(
  prisma: PrismaClient,
  { bucket, from }: { readonly bucket: 'hour' | 'day'; readonly from: Date },
): Promise<(SignInCounts & { start: Date })[]> {
  return prisma.$queryRaw<(SignInCounts & { start: Date })[]>`
    SELECT
      date_trunc(${bucket}::text, created_at, 'UTC') AS start,
      (count(*) FILTER (WHERE action = ${AUDIT_ACTIONS.AUTH_LOGIN_SUCCEEDED}))::int AS succeeded,
      (count(*) FILTER (WHERE action IN (${FAILED_ACTIONS})))::int AS failed,
      sum(${BLOCKED_COUNT}) AS blocked
    FROM audit_logs
    WHERE created_at >= ${from}
      AND action IN (
        ${AUDIT_ACTIONS.AUTH_LOGIN_SUCCEEDED},
        ${AUDIT_ACTIONS.AUTH_SIGN_IN_BLOCKED},
        ${FAILED_ACTIONS}
      )
    GROUP BY 1`;
}

export async function findSignInSignals(prisma: PrismaClient, from: Date): Promise<SignInSignals> {
  const [signals] = await prisma.$queryRaw<SignInSignals[]>`
    SELECT
      count(DISTINCT ip_hash)::int AS "failedSources",
      (count(*) FILTER (
        WHERE COALESCE(failure_reason, metadata ->> 'reason') = ${LOGIN_FAILURE_REASONS.UNKNOWN_ACCOUNT}
      ))::int AS "unknownEmails",
      (count(*) FILTER (WHERE action = ${AUDIT_ACTIONS.TWO_FACTOR_VERIFY_FAILED}))::int AS "wrongCodes"
    FROM audit_logs
    WHERE created_at >= ${from} AND action IN (${FAILED_ACTIONS})`;
  return signals ?? { failedSources: 0, unknownEmails: 0, wrongCodes: 0 };
}

/** The busiest 60 minutes, wherever they start, so a burst across a full hour is not split in two. */
export async function findSignInPeaks(prisma: PrismaClient, from: Date): Promise<SignInPeaks> {
  const [peaks] = await prisma.$queryRaw<SignInPeaks[]>`
    SELECT
      COALESCE(max(unsuccessful), 0)::float8 AS unsuccessful,
      COALESCE(max(wrong_codes), 0)::int AS "wrongCodes"
    FROM (
      SELECT
        sum(
          CASE WHEN action IN (${FAILED_ACTIONS}) THEN 1 ELSE ${BLOCKED_COUNT} END
        ) OVER last_hour AS unsuccessful,
        count(*) FILTER (WHERE action = ${AUDIT_ACTIONS.TWO_FACTOR_VERIFY_FAILED})
          OVER last_hour AS wrong_codes
      FROM audit_logs
      WHERE created_at >= ${from}
        AND action IN (${AUDIT_ACTIONS.AUTH_SIGN_IN_BLOCKED}, ${FAILED_ACTIONS})
      WINDOW last_hour AS (
        ORDER BY created_at RANGE BETWEEN INTERVAL '1 hour' PRECEDING AND CURRENT ROW
      )
    ) AS hours`;
  return peaks ?? { unsuccessful: 0, wrongCodes: 0 };
}

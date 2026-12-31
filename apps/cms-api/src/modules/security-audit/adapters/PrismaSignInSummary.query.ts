import { Prisma } from '../../../generated/prisma/client';
import type { PrismaClient } from '../../../infrastructure/database/PrismaClient.adapter';
import type { SignInSummaryRecord } from '../application/AuditLogView.mapper';
import type { SignInSummaryFilter } from '../domain/AuditLogQuery.rules';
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

/** SA-12: one record per sign-in identity, most failures first, then latest attempt. */
export async function findSignInSummaryPage(
  prisma: PrismaClient,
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
    prisma.$queryRaw<SignInSummaryRow[]>`
        ${summary}
        SELECT s.*, c.failures_by_reason
        FROM summary s LEFT JOIN reason_counts c USING (identity)
        ORDER BY s.failure_count DESC, s.last_attempt_at DESC, s.identity
        LIMIT ${filter.pageSize} OFFSET ${(filter.page - 1) * filter.pageSize}`,
    prisma.$queryRaw<{ total: number }[]>`
        WITH events AS (${events}) SELECT count(DISTINCT identity)::int AS total FROM events`,
  ]);
  const accountIds = rows.flatMap((row) => row.actor_id ?? []);
  const accounts =
    accountIds.length === 0
      ? []
      : await prisma.account.findMany({
          where: { id: { in: accountIds } },
          select: {
            id: true,
            documentId: true,
            displayName: true,
            role: { select: { name: true } },
          },
        });
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  return {
    rows: rows.map((row) => {
      const account = row.actor_id === null ? undefined : accountById.get(row.actor_id);
      return {
        account:
          account === undefined
            ? null
            : {
                documentId: account.documentId,
                displayName: account.displayName,
                roleName: account.role.name,
              },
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

import { HttpStatus } from '@nestjs/common';

import { Prisma } from '../../../generated/prisma/client';
import type { PrismaClient } from '../../../infrastructure/database/PrismaClient.adapter';
import type { ActivityCount, ActivityCountQuery } from '../application/ActivityStats.service';
import { AUDIT_ACTIONS } from '../domain/SecurityAudit.constants';

/**
 * SA-19: reads no column but the day and the action. A `reviewer.request` row
 * counts only with a numeric status below 400, so a refused or malformed one
 * never does; CASE keeps the cast away from every other row's metadata.
 */
export function findActivityCounts(
  prisma: PrismaClient,
  { actions, from, before }: ActivityCountQuery,
): Promise<ActivityCount[]> {
  return prisma.$queryRaw<ActivityCount[]>`
    SELECT
      to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
      action,
      count(*)::int AS count
    FROM audit_logs
    WHERE created_at >= ${from}
      AND created_at < ${before}
      AND action IN (${Prisma.join([...actions])})
      AND CASE
        WHEN action <> ${AUDIT_ACTIONS.REVIEWER_REQUEST}::text THEN true
        WHEN jsonb_typeof(metadata -> 'status') = 'number'
          THEN (metadata ->> 'status')::numeric < ${HttpStatus.BAD_REQUEST}
        ELSE false
      END
    GROUP BY 1, 2`;
}

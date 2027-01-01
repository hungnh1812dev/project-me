import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import {
  ONE_MINUTE_MS,
  RATE_LIMIT_KEY_SOURCES,
  type RateLimitRule,
} from '../../../common/constants/Limits.constants';
import { Throttle } from '../../../common/guards/Throttle.guard';
import { parseRequest } from '../../../common/http/RequestParsing.rules';
import {
  ACTIVITY_STATS_SUBJECT,
  JwtAuthGuard,
  PermissionAction,
  PermissionGuard,
  RequirePermission,
  ReviewerReadable,
} from '../../access';
import {
  ACTIVITY_STATS_DAYS,
  ActivityStatsService,
  type ActivityStats,
} from '../../security-audit';

const ACTIVITY_STATS_ROUTE = 'activity-stats';

export const ACTIVITY_STATS_RATE_LIMIT_POLICIES = {
  ACTIVITY_STATS: [
    {
      name: 'activity-stats:actor',
      keySource: RATE_LIMIT_KEY_SOURCES.ACTOR,
      maxHits: 30,
      windowMs: ONE_MINUTE_MS,
    },
  ],
} as const satisfies Record<string, readonly RateLimitRule[]>;

const [DEFAULT_DAYS] = ACTIVITY_STATS_DAYS;

/** Exact texts only: `7.0`, `1e1` or a repeated `days` never reach the cache key. */
const activityStatsQuerySchema = z.strictObject({
  days: z
    .enum(ACTIVITY_STATS_DAYS.map(String), {
      error: `Must be one of ${ACTIVITY_STATS_DAYS.join(', ')}`,
    })
    .optional()
    .transform((text) => ACTIVITY_STATS_DAYS.find((days) => String(days) === text) ?? DEFAULT_DAYS),
});

/**
 * SA-18: counts made from the audit log, open to a granted role, unlike the
 * owner-only `AuditLogsController` (SA-1). The handler never sees the caller:
 * the guards decide who gets in, and everyone who does gets the same answer.
 */
@Controller(ACTIVITY_STATS_ROUTE)
export class ActivityStatsController {
  constructor(private readonly activityStats: ActivityStatsService) {}

  @Get()
  @Throttle(ACTIVITY_STATS_RATE_LIMIT_POLICIES.ACTIVITY_STATS)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @ReviewerReadable()
  @RequirePermission({ action: PermissionAction.read, subject: ACTIVITY_STATS_SUBJECT })
  @UseGuards(JwtAuthGuard, PermissionGuard)
  read(@Query() query: unknown): Promise<ActivityStats> {
    return this.activityStats.statsOf(parseRequest(activityStatsQuerySchema, query).days);
  }
}

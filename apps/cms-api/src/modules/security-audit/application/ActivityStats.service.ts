import { Inject, Injectable } from '@nestjs/common';

import { MS_PER_DAY, MS_PER_MINUTE } from '../../../common/constants/Time.constants';
import { Clock } from '../../../common/time/Clock.service';
import { AUDIT_ACTIONS, type AuditAction } from '../domain/SecurityAudit.constants';

export const ACTIVITY_STATS_STORE = Symbol('ACTIVITY_STATS_STORE');

/** How long one computed answer is served without a database read (SA-20). */
export const ACTIVITY_STATS_CACHE_TTL_MS = 10 * MS_PER_MINUTE;

/** The only ranges a caller may ask for (SA-18), so the cache holds one entry per value and day. */
export const ACTIVITY_STATS_DAYS = [7, 30] as const;
export type ActivityStatsDays = (typeof ACTIVITY_STATS_DAYS)[number];

/**
 * SA-19 allowlist: the only audit actions ever counted, by group. Every caller
 * may read these counts, so an action that tells an attacker something (a
 * sign-in, a failure, a refusal, a change of access) never joins.
 */
export const ACTIVITY_STATS_ACTIONS_BY_GROUP = {
  reviewer: [AUDIT_ACTIONS.REVIEWER_SESSION_CREATED, AUDIT_ACTIONS.REVIEWER_REQUEST],
  media: [AUDIT_ACTIONS.MEDIA_DELETED, AUDIT_ACTIONS.MEDIA_REPLACED],
} as const satisfies Record<string, readonly AuditAction[]>;

export type ActivityStatsGroup = keyof typeof ACTIVITY_STATS_ACTIONS_BY_GROUP;

const ACTIVITY_STATS_GROUPS = Object.keys(ACTIVITY_STATS_ACTIONS_BY_GROUP) as ActivityStatsGroup[];
const COUNTED_ACTIONS: readonly AuditAction[] = Object.values(
  ACTIVITY_STATS_ACTIONS_BY_GROUP,
).flat();

/** Rows of one action on one UTC day (`YYYY-MM-DD`). */
export interface ActivityCount {
  readonly date: string;
  readonly action: string;
  readonly count: number;
}

export interface ActivityCountQuery {
  readonly actions: readonly AuditAction[];
  readonly from: Date;
  readonly before: Date;
}

export interface ActivityStatsStore {
  /** Counts per UTC day and action with `from <= created_at < before`; a refused reviewer request is left out. */
  findActivityCounts(query: ActivityCountQuery): Promise<readonly ActivityCount[]>;
  oldestCreatedAt(): Promise<Date | null>;
}

/** The whole answer of `GET /activity-stats`: dates and counts only, the same for every caller. */
export interface ActivityStats {
  readonly days: ActivityStatsDays;
  readonly from: string;
  readonly to: string;
  /** First day of the range whose rows are all still stored; null when there is none. */
  readonly dataFrom: string | null;
  readonly daily: readonly {
    readonly date: string;
    readonly reviewerVisits: number;
    readonly reviewerReads: number;
  }[];
  readonly groups: readonly { readonly group: ActivityStatsGroup; readonly count: number }[];
}

interface CacheEntry {
  readonly stats: Promise<ActivityStats>;
  readonly expiresAt: number;
}

function startOfUtcDay(timeMs: number): number {
  return Math.floor(timeMs / MS_PER_DAY) * MS_PER_DAY;
}

function utcDateOf(timeMs: number): string {
  return new Date(timeMs).toISOString().slice(0, 'YYYY-MM-DD'.length);
}

/** The day of the oldest row may have lost rows, so whole days begin after it. */
function firstWholeDay(oldestAt: Date | null, from: number, before: number): number | null {
  if (oldestAt === null) return null;
  if (oldestAt.getTime() < from) return from;
  const dayAfterOldest = startOfUtcDay(oldestAt.getTime()) + MS_PER_DAY;
  return dayAfterOldest < before ? dayAfterOldest : null;
}

/**
 * SA-18..SA-20: counts from the audit rows, kept in this process. The route
 * checks session, permission and rate limit before it asks for an answer.
 */
@Injectable()
export class ActivityStatsService {
  /** Holds running computations too, so callers that arrive together share one. */
  private readonly cache = new Map<string, CacheEntry>();

  constructor(
    @Inject(ACTIVITY_STATS_STORE) private readonly store: ActivityStatsStore,
    private readonly clock: Clock,
  ) {}

  statsOf(days: ActivityStatsDays): Promise<ActivityStats> {
    const now = this.clock.now();
    const today = startOfUtcDay(now);
    const key = `${days}:${today}`;
    const cached = this.cache.get(key);
    if (cached !== undefined && cached.expiresAt > now) return cached.stats;

    this.dropExpired(now);
    const entry: CacheEntry = {
      stats: this.compute(days, today),
      expiresAt: now + ACTIVITY_STATS_CACHE_TTL_MS,
    };
    this.cache.set(key, entry);
    entry.stats.catch(() => {
      if (this.cache.get(key) === entry) this.cache.delete(key);
    });
    return entry.stats;
  }

  /** Call after audit rows were deleted; a computation still running is forgotten with the rest. */
  dropCached(): void {
    this.cache.clear();
  }

  private dropExpired(now: number): void {
    for (const [key, { expiresAt }] of this.cache) {
      if (expiresAt <= now) this.cache.delete(key);
    }
  }

  private async compute(days: ActivityStatsDays, today: number): Promise<ActivityStats> {
    const from = today - days * MS_PER_DAY;
    const dataFrom = firstWholeDay(await this.store.oldestCreatedAt(), from, today);
    const counts =
      dataFrom === null
        ? []
        : await this.store.findActivityCounts({
            actions: COUNTED_ACTIONS,
            from: new Date(dataFrom),
            before: new Date(today),
          });
    const wholeDayCount = dataFrom === null ? 0 : (today - dataFrom) / MS_PER_DAY;
    const countOf = (actions: readonly AuditAction[], date?: string): number =>
      counts
        .filter((entry) => actions.some((action) => action === entry.action))
        .filter((entry) => date === undefined || entry.date === date)
        .reduce((sum, { count }) => sum + count, 0);
    return {
      days,
      from: utcDateOf(from),
      to: utcDateOf(today - MS_PER_DAY),
      dataFrom: dataFrom === null ? null : utcDateOf(dataFrom),
      daily: Array.from({ length: wholeDayCount }, (_, index) => {
        const date = utcDateOf((dataFrom ?? today) + index * MS_PER_DAY);
        return {
          date,
          reviewerVisits: countOf([AUDIT_ACTIONS.REVIEWER_SESSION_CREATED], date),
          reviewerReads: countOf([AUDIT_ACTIONS.REVIEWER_REQUEST], date),
        };
      }),
      groups: ACTIVITY_STATS_GROUPS.map((group) => ({
        group,
        count: countOf(ACTIVITY_STATS_ACTIONS_BY_GROUP[group]),
      })),
    };
  }
}

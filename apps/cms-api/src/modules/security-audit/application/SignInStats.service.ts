import { Inject, Injectable } from '@nestjs/common';

import { SharedAnswerCache } from '../../../common/cache/SharedAnswer.cache';
import { MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE } from '../../../common/constants/Time.constants';
import { Clock } from '../../../common/time/Clock.service';

export const SIGN_IN_STATS_STORE = Symbol('SIGN_IN_STATS_STORE');

/** Short, because the owner looks at it to see an attack that is going on (SA-23). */
export const SIGN_IN_STATS_CACHE_TTL_MS = MS_PER_MINUTE;

/** The only ranges (SA-23): how many buckets, the running one included, and how long each is. */
export const SIGN_IN_STATS_RANGES = {
  '24h': { bucket: 'hour', bucketMs: MS_PER_HOUR, bucketCount: 24 },
  '7d': { bucket: 'day', bucketMs: MS_PER_DAY, bucketCount: 7 },
  '30d': { bucket: 'day', bucketMs: MS_PER_DAY, bucketCount: 30 },
} as const;
export type SignInStatsRange = keyof typeof SIGN_IN_STATS_RANGES;
export const DEFAULT_SIGN_IN_STATS_RANGE: SignInStatsRange = '24h';

/** SA-23: this many within any 60 minutes of the last 24 hours raises the warning. */
export const SIGN_IN_ALERT_THRESHOLDS = {
  /** Failed and blocked attempts together. */
  UNSUCCESSFUL: 10,
  /** Wrong 2FA codes: the password before each of them was right. */
  WRONG_CODES: 3,
} as const;
export const SIGN_IN_ALERT_LOOKBACK_MS = MS_PER_DAY;

export interface SignInCounts {
  readonly succeeded: number;
  readonly failed: number;
  /** Refused by a rate limit or the human check, before the password or code was looked at (SA-22). */
  readonly blocked: number;
}

export interface SignInSignals {
  /** Different IP hashes among the failed attempts. */
  readonly failedSources: number;
  readonly unknownEmails: number;
  readonly wrongCodes: number;
}

/** The highest count within any 60 minutes. */
export interface SignInPeaks {
  readonly unsuccessful: number;
  readonly wrongCodes: number;
}

export interface SignInStatsStore {
  /** Counts per UTC hour or day from `from` on; a bucket with no attempt may be left out. */
  findSignInBuckets(query: {
    readonly bucket: 'hour' | 'day';
    readonly from: Date;
  }): Promise<readonly (SignInCounts & { readonly start: Date })[]>;
  findSignInSignals(from: Date): Promise<SignInSignals>;
  findSignInPeaks(from: Date): Promise<SignInPeaks>;
  oldestCreatedAt(): Promise<Date | null>;
}

export type SignInAlert = 'many_unsuccessful' | 'wrong_codes';

/** The whole answer of `GET /audit-logs/sign-in-stats`: counts only, for the owner only. */
export interface SignInStats {
  readonly range: SignInStatsRange;
  readonly bucket: 'hour' | 'day';
  /** Time of the oldest stored row when the range starts before it; null when the whole range is stored. */
  readonly storedFrom: string | null;
  readonly buckets: readonly (SignInCounts & { readonly start: string })[];
  readonly totals: SignInCounts;
  readonly signals: SignInSignals;
  /** About the last 24 hours, whatever the range. */
  readonly alerts: readonly SignInAlert[];
}

function alertsOf({ unsuccessful, wrongCodes }: SignInPeaks): SignInAlert[] {
  const alerts: SignInAlert[] = [];
  if (unsuccessful >= SIGN_IN_ALERT_THRESHOLDS.UNSUCCESSFUL) alerts.push('many_unsuccessful');
  if (wrongCodes >= SIGN_IN_ALERT_THRESHOLDS.WRONG_CODES) alerts.push('wrong_codes');
  return alerts;
}

const NO_ATTEMPTS: SignInCounts = { succeeded: 0, failed: 0, blocked: 0 };

/**
 * SA-23: shows the owner whether sign-in is under attack. Kept apart from
 * `ActivityStatsService`, whose answer other roles may read: the two share no
 * cache entry. The route checks the owner before it asks.
 */
@Injectable()
export class SignInStatsService {
  private readonly cache = new SharedAnswerCache<SignInStats>(SIGN_IN_STATS_CACHE_TTL_MS);

  constructor(
    @Inject(SIGN_IN_STATS_STORE) private readonly store: SignInStatsStore,
    private readonly clock: Clock,
  ) {}

  statsOf(range: SignInStatsRange): Promise<SignInStats> {
    const now = this.clock.now();
    return this.cache.answerOf(range, now, () => this.compute(range, now));
  }

  /** Call after audit rows were deleted. */
  dropCached(): void {
    this.cache.clear();
  }

  private async compute(range: SignInStatsRange, now: number): Promise<SignInStats> {
    const { bucket, bucketMs, bucketCount } = SIGN_IN_STATS_RANGES[range];
    const from = (Math.floor(now / bucketMs) - (bucketCount - 1)) * bucketMs;
    const [found, signals, peaks, oldestAt] = await Promise.all([
      this.store.findSignInBuckets({ bucket, from: new Date(from) }),
      this.store.findSignInSignals(new Date(from)),
      this.store.findSignInPeaks(new Date(now - SIGN_IN_ALERT_LOOKBACK_MS)),
      this.store.oldestCreatedAt(),
    ]);
    const countsByStart = new Map(
      found.map(({ start, succeeded, failed, blocked }) => [
        start.getTime(),
        { succeeded, failed, blocked },
      ]),
    );
    const buckets = Array.from({ length: bucketCount }, (_, index) => {
      const start = from + index * bucketMs;
      return {
        start: new Date(start).toISOString(),
        ...(countsByStart.get(start) ?? NO_ATTEMPTS),
      };
    });
    return {
      range,
      bucket,
      storedFrom: oldestAt !== null && oldestAt.getTime() > from ? oldestAt.toISOString() : null,
      buckets,
      totals: buckets.reduce<SignInCounts>(
        (sum, { succeeded, failed, blocked }) => ({
          succeeded: sum.succeeded + succeeded,
          failed: sum.failed + failed,
          blocked: sum.blocked + blocked,
        }),
        NO_ATTEMPTS,
      ),
      signals,
      alerts: alertsOf(peaks),
    };
  }
}

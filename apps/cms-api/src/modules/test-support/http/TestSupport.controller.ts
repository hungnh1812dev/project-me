import { Controller, HttpCode, HttpStatus, Inject, Post } from '@nestjs/common';

import { RATE_LIMIT_STORE, type RateLimitStore } from '../../../common/rate-limit/RateLimit.store';
import { VersionCache } from '../../access';
import { TwoFactorChallengeStore } from '../../identity';
import { ActivityStatsService } from '../../security-audit';

export const TEST_SUPPORT_ROUTES = {
  ROOT: 'test-support',
  RESET_RATE_LIMITS: 'rate-limits/reset',
} as const;

/**
 * Only registered when `rateLimit.resetEnabled` is set (a non-production stack that opted in
 * with ALLOW_LOGIN_RATE_LIMIT_OVERRIDE=smoke). The route has no login: the config flag is the gate.
 */
@Controller(TEST_SUPPORT_ROUTES.ROOT)
export class TestSupportController {
  constructor(
    @Inject(RATE_LIMIT_STORE) private readonly rateLimits: RateLimitStore,
    private readonly versions: VersionCache,
    private readonly challenges: TwoFactorChallengeStore,
    private readonly activityStats: ActivityStatsService,
  ) {}

  /**
   * Clears the in-process state that a database restore would leave stale: the rate-limit
   * counters, the cached account and role versions, the 2FA challenge counters and the kept
   * activity statistics.
   */
  @Post(TEST_SUPPORT_ROUTES.RESET_RATE_LIMITS)
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetRateLimits(): Promise<void> {
    await this.rateLimits.reset();
    this.versions.clear();
    this.challenges.clear();
    this.activityStats.dropCached();
  }
}

import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';

import { startIntervalJob } from '../../../infrastructure/scheduling/IntervalJob.adapter';
import { IS_REVIEWER_FEATURE_ENABLED } from '../application/Reviewer.port';
import { ReviewerIdleService } from '../application/ReviewerIdle.service';
import { REVIEWER_IDLE_SWEEP_INTERVAL_MS } from '../domain/Reviewer.constants';

/**
 * Runs `ReviewerIdleService.sweep` on an interval, so a seat frees without any request from
 * the idle reviewer (RV-16). With several replicas every one runs it; the conditional end
 * leaves one audit row per session.
 */
@Injectable()
export class ReviewerIdleJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ReviewerIdleJob.name);
  private stop: (() => void) | undefined;

  constructor(
    private readonly idle: ReviewerIdleService,
    @Inject(IS_REVIEWER_FEATURE_ENABLED)
    private readonly isFeatureEnabled: boolean,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.isFeatureEnabled) {
      this.logger.log('Reviewer idle job not started: REVIEWER_FEATURE_ENABLED is off');
      return;
    }
    this.stop = startIntervalJob({
      intervalMs: REVIEWER_IDLE_SWEEP_INTERVAL_MS,
      run: () => this.run(),
      onError: (error) =>
        this.logger.error(
          `Reviewer idle sweep failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        ),
    });
  }

  onModuleDestroy(): void {
    this.stop?.();
  }

  /** Returns how many sessions were ended. */
  run(): Promise<number> {
    return this.idle.sweep();
  }
}

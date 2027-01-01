import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';

import { startIntervalJob } from '../../../infrastructure/scheduling/IntervalJob.adapter';
import { BlockedSignInsService } from '../application/BlockedSignIns.service';
import { BLOCKED_SIGN_INS_INTERVAL_MS } from '../domain/SecurityAudit.constants';

/** SA-22: stores the blocked sign-in counts every minute and once more at shutdown. */
@Injectable()
export class BlockedSignInsJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(BlockedSignInsJob.name);
  private stop: (() => void) | undefined;

  constructor(private readonly blocked: BlockedSignInsService) {}

  onApplicationBootstrap(): void {
    this.stop = startIntervalJob({
      intervalMs: BLOCKED_SIGN_INS_INTERVAL_MS,
      run: () => this.blocked.store(),
      onError: (error) => this.logFailure(error),
    });
  }

  async onModuleDestroy(): Promise<void> {
    this.stop?.();
    await this.blocked.store().catch((error: unknown) => this.logFailure(error));
  }

  private logFailure(error: unknown): void {
    this.logger.error(error instanceof Error ? error.message : 'Blocked sign-ins were not stored');
  }
}

import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';

import { Clock } from '../../../common/time/Clock.service';
import { startIntervalJob } from '../../../infrastructure/scheduling/IntervalJob.adapter';
import { AuditLogsService } from '../application/AuditLogs.service';
import { AUDIT_LOG_RETENTION_INTERVAL_MS } from '../domain/SecurityAudit.constants';

/**
 * SA-5: deletes audit rows older than the retention every hour. Always on;
 * with several replicas every one runs it and the batches never overlap.
 * Errors are logged without row content.
 */
@Injectable()
export class AuditLogRetentionJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AuditLogRetentionJob.name);
  private stop: (() => void) | undefined;

  constructor(
    private readonly auditLogs: AuditLogsService,
    private readonly clock: Clock,
  ) {}

  onApplicationBootstrap(): void {
    this.stop = startIntervalJob({
      intervalMs: AUDIT_LOG_RETENTION_INTERVAL_MS,
      run: () => this.run(),
      onError: (error) =>
        this.logger.error(
          `Audit log retention failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        ),
    });
  }

  onModuleDestroy(): void {
    this.stop?.();
  }

  /** Returns how many rows were deleted. */
  run(): Promise<number> {
    return this.auditLogs.purgeExpired(new Date(this.clock.now()));
  }
}

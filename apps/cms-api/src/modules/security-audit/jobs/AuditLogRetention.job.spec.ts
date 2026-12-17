import { Logger } from '@nestjs/common';

import * as intervalJob from '../../../infrastructure/scheduling/IntervalJob.adapter';
import type { AuditLogsService } from '../application/AuditLogs.service';
import { AUDIT_LOG_RETENTION_INTERVAL_MS } from '../domain/SecurityAudit.constants';
import { AuditLogRetentionJob } from './AuditLogRetention.job';

const NOW_MS = Date.UTC(2026, 11, 14, 12);

describe('AuditLogRetentionJob (SA-5)', () => {
  afterEach(() => jest.restoreAllMocks());

  function setup() {
    const purgeExpired = jest.fn().mockResolvedValue(4);
    const stop = jest.fn();
    const start = jest.spyOn(intervalJob, 'startIntervalJob').mockReturnValue(stop);
    const job = new AuditLogRetentionJob({ purgeExpired } as unknown as AuditLogsService, {
      now: () => NOW_MS,
    });
    return { job, start, stop, purgeExpired };
  }

  it('starts an hourly interval at boot with no switch and stops it on destroy', () => {
    const { job, start, stop } = setup();
    job.onApplicationBootstrap();
    expect(start).toHaveBeenCalledWith(
      expect.objectContaining({ intervalMs: AUDIT_LOG_RETENTION_INTERVAL_MS }),
    );
    job.onModuleDestroy();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('purges with the clock time and returns the count', async () => {
    const { job, purgeExpired } = setup();
    await expect(job.run()).resolves.toBe(4);
    expect(purgeExpired).toHaveBeenCalledWith(new Date(NOW_MS));
  });

  it('logs a failure without row content', () => {
    const { job, start } = setup();
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    job.onApplicationBootstrap();
    const { onError } = start.mock.calls[0]![0];
    onError(new Error('connection lost'));
    expect(error).toHaveBeenCalledWith('Audit log retention failed: connection lost');
  });
});

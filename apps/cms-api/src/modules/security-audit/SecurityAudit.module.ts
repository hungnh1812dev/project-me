import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../infrastructure/database/Database.module';
import { AuditRequestContextStore } from './adapters/AuditRequestContext.store';
import { PrismaAuditLogRepository } from './adapters/PrismaAuditLog.repository';
import { ACTIVITY_STATS_STORE, ActivityStatsService } from './application/ActivityStats.service';
import { AUDIT_LOG_STORE, AuditLogsService } from './application/AuditLogs.service';
import {
  AUDIT_LOG_WRITER,
  AUDIT_REQUEST_CONTEXT,
  SecurityAuditService,
} from './application/SecurityAudit.service';
import { AuditLogRetentionJob } from './jobs/AuditLogRetention.job';

/** D15 security audit: the one provider of `SecurityAuditService` (writes) `AuditLogsService` (owner read and purge) and `ActivityStatsService` (shared counts). */
@Module({
  imports: [DatabaseModule],
  providers: [
    SecurityAuditService,
    AuditLogsService,
    ActivityStatsService,
    AuditLogRetentionJob,
    PrismaAuditLogRepository,
    AuditRequestContextStore,
    { provide: AUDIT_REQUEST_CONTEXT, useExisting: AuditRequestContextStore },
    { provide: AUDIT_LOG_WRITER, useExisting: PrismaAuditLogRepository },
    { provide: AUDIT_LOG_STORE, useExisting: PrismaAuditLogRepository },
    { provide: ACTIVITY_STATS_STORE, useExisting: PrismaAuditLogRepository },
  ],
  exports: [SecurityAuditService, AuditLogsService, ActivityStatsService, AUDIT_REQUEST_CONTEXT],
})
export class SecurityAuditModule {}

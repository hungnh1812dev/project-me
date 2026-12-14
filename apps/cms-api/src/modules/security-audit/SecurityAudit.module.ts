import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../infrastructure/database/Database.module';
import { PrismaAuditLogRepository } from './adapters/PrismaAuditLog.repository';
import { AUDIT_LOG_STORE, AuditLogsService } from './application/AuditLogs.service';
import { AUDIT_LOG_WRITER, SecurityAuditService } from './application/SecurityAudit.service';
import { AuditLogRetentionJob } from './jobs/AuditLogRetention.job';

/** D15 security audit: the one provider of `SecurityAuditService` (writes) and `AuditLogsService` (owner read and purge). */
@Module({
  imports: [DatabaseModule],
  providers: [
    SecurityAuditService,
    AuditLogsService,
    AuditLogRetentionJob,
    PrismaAuditLogRepository,
    { provide: AUDIT_LOG_WRITER, useExisting: PrismaAuditLogRepository },
    { provide: AUDIT_LOG_STORE, useExisting: PrismaAuditLogRepository },
  ],
  exports: [SecurityAuditService, AuditLogsService],
})
export class SecurityAuditModule {}

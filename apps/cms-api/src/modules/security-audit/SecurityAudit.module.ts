import { Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';

import { DatabaseModule } from '../../infrastructure/database/Database.module';
import { AuditRequestContextStore } from './adapters/AuditRequestContext.store';
import { PrismaAuditLogRepository } from './adapters/PrismaAuditLog.repository';
import { AUDIT_LOG_STORE, AuditLogsService } from './application/AuditLogs.service';
import {
  AUDIT_LOG_WRITER,
  AUDIT_REQUEST_CONTEXT,
  SecurityAuditService,
} from './application/SecurityAudit.service';
import { AuditRequestContextMiddleware } from './http/AuditRequestContext.middleware';
import { AuditLogRetentionJob } from './jobs/AuditLogRetention.job';

/** Path-to-regexp v8 wildcard matching every path. */
const ALL_ROUTES = '{*path}';

/** D15 security audit: the one provider of `SecurityAuditService` (writes) and `AuditLogsService` (owner read and purge). */
@Module({
  imports: [DatabaseModule],
  providers: [
    SecurityAuditService,
    AuditLogsService,
    AuditLogRetentionJob,
    PrismaAuditLogRepository,
    AuditRequestContextStore,
    { provide: AUDIT_REQUEST_CONTEXT, useExisting: AuditRequestContextStore },
    { provide: AUDIT_LOG_WRITER, useExisting: PrismaAuditLogRepository },
    { provide: AUDIT_LOG_STORE, useExisting: PrismaAuditLogRepository },
  ],
  exports: [SecurityAuditService, AuditLogsService, AUDIT_REQUEST_CONTEXT],
})
export class SecurityAuditModule implements NestModule {
  /** Every route, so each row of any request carries its context (SA-8). */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(AuditRequestContextMiddleware).forRoutes(ALL_ROUTES);
  }
}

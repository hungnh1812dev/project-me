import { Module } from '@nestjs/common';

import { AccessModule } from '../access';
import { IdentityModule } from '../identity';
import { SecurityAuditModule } from '../security-audit';
import { AuditLogPurgeService } from './application/AuditLogPurge.service';
import { ActivityStatsController } from './http/ActivityStats.controller';
import { AuditLogsController } from './http/AuditLogs.controller';

/** Owner-only routes to read and purge the audit log (SA-1, SA-2, SA-6), and the shared counts route (SA-18). */
@Module({
  imports: [AccessModule, IdentityModule, SecurityAuditModule],
  controllers: [AuditLogsController, ActivityStatsController],
  providers: [AuditLogPurgeService],
})
export class AuditLogAdminModule {}

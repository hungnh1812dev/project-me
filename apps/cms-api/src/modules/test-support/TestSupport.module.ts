import { Module } from '@nestjs/common';

import { AccessModule } from '../access';
import { DocumentsModule } from '../documents';
import { IdentityModule } from '../identity';
import { SecurityAuditModule } from '../security-audit';
import { TestSupportController } from './http/TestSupport.controller';

/** Test-only routes. AppModule imports it only when the config allows it. */
@Module({
  imports: [AccessModule, DocumentsModule, IdentityModule, SecurityAuditModule],
  controllers: [TestSupportController],
})
export class TestSupportModule {}

import { Module } from '@nestjs/common';

import { AccessModule } from '../access';
import { IdentityModule } from '../identity';
import { TestSupportController } from './http/TestSupport.controller';

/** Test-only routes. AppModule imports it only when the config allows it. */
@Module({
  imports: [AccessModule, IdentityModule],
  controllers: [TestSupportController],
})
export class TestSupportModule {}

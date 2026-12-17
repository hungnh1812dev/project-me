import {
  Module,
  type MiddlewareConsumer,
  type NestModule,
  type OnModuleInit,
} from '@nestjs/common';

import { type IAppConfig } from '../../config/AppConfig.setup';
import { APP_CONFIG } from '../../config/Config.constants';
import { DatabaseModule } from '../../infrastructure/database/Database.module';
import { AccessModule } from '../access';
import { HumanCheckModule } from '../human-check';
import { AccessSessionService, IdentityModule } from '../identity';
import { SecurityAuditModule } from '../security-audit';
import { PrismaReviewerRepository } from './adapters/PrismaReviewer.repository';
import { PrismaReviewerAccountAdapter } from './adapters/PrismaReviewerAccount.adapter';
import {
  IS_REVIEWER_FEATURE_ENABLED,
  REVIEWER_ACCOUNT_GATEWAY,
  REVIEWER_IP_KEY,
  REVIEWER_REPOSITORY,
} from './application/Reviewer.port';
import { deriveReviewerIpKey, ReviewerAccessService } from './application/ReviewerAccess.service';
import { ReviewerActivityService } from './application/ReviewerActivity.service';
import { ReviewerCleanupService } from './application/ReviewerCleanup.service';
import { ReviewerIdleService } from './application/ReviewerIdle.service';
import { ReviewerController } from './http/Reviewer.controller';
import { ReviewerActivityMiddleware } from './http/ReviewerActivity.middleware';
import { ReviewerPassController } from './http/ReviewerPass.controller';
import { ReviewerCleanupJob } from './jobs/ReviewerCleanup.job';
import { ReviewerIdleJob } from './jobs/ReviewerIdle.job';

/** Path-to-regexp v8 wildcard matching every path. */
const ACTIVITY_ROUTES = '{*path}';

/** Reviewer toggle, sessions, Turnstile check and cleanup (D2). */
@Module({
  imports: [AccessModule, DatabaseModule, HumanCheckModule, IdentityModule, SecurityAuditModule],
  controllers: [ReviewerController, ReviewerPassController],
  providers: [
    ReviewerAccessService,
    ReviewerActivityService,
    ReviewerCleanupService,
    ReviewerCleanupJob,
    ReviewerIdleService,
    ReviewerIdleJob,
    { provide: REVIEWER_REPOSITORY, useClass: PrismaReviewerRepository },
    {
      provide: REVIEWER_ACCOUNT_GATEWAY,
      useClass: PrismaReviewerAccountAdapter,
    },
    {
      provide: IS_REVIEWER_FEATURE_ENABLED,
      inject: [APP_CONFIG],
      useFactory: (config: IAppConfig) => config.reviewer.isFeatureEnabled,
    },
    {
      provide: REVIEWER_IP_KEY,
      inject: [APP_CONFIG],
      useFactory: (config: IAppConfig) => deriveReviewerIpKey(config.secrets.otpPepper),
    },
  ],
})
export class ReviewerModule implements NestModule, OnModuleInit {
  constructor(
    private readonly sessions: AccessSessionService,
    private readonly idle: ReviewerIdleService,
  ) {}

  /** Identity asks this module on each reviewer token (RV-16); until then it refuses them all. */
  onModuleInit(): void {
    this.sessions.registerReviewerSessionGate(this.idle);
  }

  /** Every route, so refused and unknown-route requests are recorded too (SA-4). */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(ReviewerActivityMiddleware).forRoutes(ACTIVITY_ROUTES);
  }
}

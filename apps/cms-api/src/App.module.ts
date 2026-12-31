import {
  Module,
  type DynamicModule,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';

import { ClientIpModule } from './common/http/ClientIp.module';
import { RateLimitModule } from './common/rate-limit/RateLimit.module';
import { ClockModule } from './common/time/Clock.module';
import { type IAppConfig } from './config/AppConfig.setup';
import { ConfigModule } from './config/Config.module';
import { LoggingModule } from './infrastructure/logging/Logging.module';
import { ActorThrottleSubjectResolver } from './modules/access';
import { AccessManagementModule } from './modules/access/management';
import { AuditLogAdminModule } from './modules/audit-log-admin';
import { BackupsModule } from './modules/backups';
import { ContentTypesModule } from './modules/content-types';
import { DocumentsModule } from './modules/documents';
import { GraphqlModule } from './modules/graphql';
import { HealthModule } from './modules/health';
import { IdentityModule } from './modules/identity';
import { MediaModule } from './modules/media';
import { ReviewerModule } from './modules/reviewer';
import { AuditRequestContextMiddleware, SecurityAuditModule } from './modules/security-audit';
import { TestSupportModule } from './modules/test-support';

/** Path-to-regexp v8 wildcard matching every path. */
const ALL_ROUTES = '{*path}';

@Module({})
export class AppModule implements NestModule {
  static forRoot(config: IAppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(config),
        ClockModule,
        LoggingModule,
        ClientIpModule,
        RateLimitModule.forRoot({
          subjectResolver: ActorThrottleSubjectResolver,
        }),
        HealthModule,
        SecurityAuditModule,
        IdentityModule,
        AccessManagementModule,
        ContentTypesModule,
        DocumentsModule,
        GraphqlModule,
        MediaModule,
        ReviewerModule,
        BackupsModule,
        AuditLogAdminModule,
        ...(config.rateLimit.resetEnabled ? [TestSupportModule] : []),
      ],
    };
  }

  /**
   * The root module's middleware runs before every other module's, so any request-time
   * code (the reviewer listener too) already sees the audit context (SA-8).
   */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(AuditRequestContextMiddleware).forRoutes(ALL_ROUTES);
  }
}

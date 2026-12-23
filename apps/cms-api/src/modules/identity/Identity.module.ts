import {
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';

import { type IAppConfig } from '../../config/AppConfig.setup';
import { APP_CONFIG } from '../../config/Config.constants';
import { DatabaseModule } from '../../infrastructure/database/Database.module';
import { MailModule } from '../../infrastructure/mail/Mail.module';
import { AccessModule } from '../access';
import { HumanCheckModule } from '../human-check';
import { MediaModule, MediaReferenceSources } from '../media';
import { SecurityAuditModule, SecurityAuditService } from '../security-audit';
import { AccountAvatarReference } from './adapters/AccountAvatarReference.adapter';
import { PrismaAccountRepository } from './adapters/PrismaAccount.repository';
import { PrismaOtpCodeRepository } from './adapters/PrismaOtpCode.repository';
import { PrismaRefreshTokenRepository } from './adapters/PrismaRefreshToken.repository';
import { PrismaSessionRevocationRepository } from './adapters/PrismaSessionRevocation.repository';
import { AccountAvatarService } from './application/account/AccountAvatar.service';
import { PasswordService } from './application/account/Password.service';
import { SecretBox } from './application/account/SecretBox.service';
import { AuthService } from './application/Auth.service';
import {
  ACCEPTS_REVIEWER_TOKENS,
  ACCOUNT_REPOSITORY,
  AUDIT_RECORDER,
  OTP_CODE_REPOSITORY,
  REFRESH_TOKEN_REPOSITORY,
  RESET_SECOND_FACTOR,
  SESSION_REVOCATION_REPOSITORY,
} from './application/Identity.port';
import { OwnerBootstrapService } from './application/owner-setup/OwnerBootstrap.service';
import { OwnerSetupService } from './application/owner-setup/OwnerSetup.service';
import { AccessSessionService } from './application/session/AccessSession.service';
import { AccessTokenService } from './application/session/AccessToken.service';
import { ReauthenticationService } from './application/session/Reauthentication.service';
import { RefreshTokenService } from './application/session/RefreshToken.service';
import { SessionRevocationService } from './application/session/SessionRevocation.service';
import { OtpService } from './application/two-factor/Otp.service';
import { TotpService } from './application/two-factor/Totp.service';
import { TwoFactorChallengeStore } from './application/two-factor/TwoFactorChallenge.store';
import { TwoFactorEmailCodeService } from './application/two-factor/TwoFactorEmailCode.service';
import { TwoFactorLoginService } from './application/two-factor/TwoFactorLogin.service';
import { TwoFactorManagementService } from './application/two-factor/TwoFactorManagement.service';
import { AllowedOriginGuard } from './http/AllowedOrigin.guard';
import { AuthController } from './http/Auth.controller';
import { JwtAuthGuard, JwtStrategy } from './http/Jwt.strategy';
import { OwnerSetupController } from './http/OwnerSetup.controller';
import { PasswordController } from './http/Password.controller';
import { TwoFactorController } from './http/TwoFactor.controller';

/** Login, JWT, refresh rotation; OTP + password lifecycle; 2FA. */
@Module({
  imports: [
    AccessModule,
    DatabaseModule,
    HumanCheckModule,
    MailModule,
    MediaModule,
    PassportModule,
    SecurityAuditModule,
  ],
  controllers: [AuthController, OwnerSetupController, PasswordController, TwoFactorController],
  providers: [
    { provide: ACCOUNT_REPOSITORY, useClass: PrismaAccountRepository },
    { provide: OTP_CODE_REPOSITORY, useClass: PrismaOtpCodeRepository },
    {
      provide: REFRESH_TOKEN_REPOSITORY,
      useClass: PrismaRefreshTokenRepository,
    },
    {
      provide: SESSION_REVOCATION_REPOSITORY,
      useClass: PrismaSessionRevocationRepository,
    },
    { provide: AUDIT_RECORDER, useExisting: SecurityAuditService },
    {
      provide: ACCEPTS_REVIEWER_TOKENS,
      inject: [APP_CONFIG],
      useFactory: (config: IAppConfig) => config.reviewer.isFeatureEnabled,
    },
    AccountAvatarReference,
    AccountAvatarService,
    AccessSessionService,
    AccessTokenService,
    AllowedOriginGuard,
    AuthService,
    JwtAuthGuard,
    JwtStrategy,
    OtpService,
    OwnerBootstrapService,
    OwnerSetupService,
    PasswordService,
    ReauthenticationService,
    RefreshTokenService,
    SecretBox,
    SessionRevocationService,
    TotpService,
    TwoFactorChallengeStore,
    TwoFactorEmailCodeService,
    TwoFactorLoginService,
    TwoFactorManagementService,
    // D8: a reset of a TOTP account needs a valid authenticator code.
    { provide: RESET_SECOND_FACTOR, useExisting: TotpService },
  ],
  exports: [
    AccessSessionService,
    TwoFactorChallengeStore,
    AccessTokenService,
    JwtAuthGuard,
    OtpService,
    ReauthenticationService,
    SessionRevocationService,
  ],
})
export class IdentityModule implements OnModuleInit, OnApplicationBootstrap, OnApplicationShutdown {
  constructor(
    private readonly auth: AuthService,
    private readonly passwords: PasswordService,
    private readonly ownerSetup: OwnerSetupService,
    private readonly avatarReference: AccountAvatarReference,
    private readonly mediaSources: MediaReferenceSources,
  ) {}

  /** Registers the avatar as a media reference; fails the start when the login dummy hash cannot be made. */
  async onModuleInit(): Promise<void> {
    this.mediaSources.register(this.avatarReference);
    await this.auth.ready();
  }

  /** Warns once when the setup token is still set after the owner exists. */
  async onApplicationBootstrap(): Promise<void> {
    await this.ownerSetup.warnWhenTokenOutlivesSetup();
  }

  /** Lets in-flight reset and invite mails finish before the process exits. */
  async onApplicationShutdown(): Promise<void> {
    await this.passwords.whenIdle();
  }
}

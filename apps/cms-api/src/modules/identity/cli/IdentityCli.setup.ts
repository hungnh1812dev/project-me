import { Clock } from '../../../common/time/Clock.service';
import { type IAppConfig } from '../../../config/AppConfig.setup';
import type { PrismaClient } from '../../../generated/prisma/client';
import { openPrisma } from '../../../infrastructure/database/PrismaClient.adapter';
import { PrismaTransactionRunner } from '../../../infrastructure/database/PrismaTransactionRunner.adapter';
import { NestAppLogger } from '../../../infrastructure/logging/NestAppLogger.adapter';
import { roleSeedServiceOf, type RoleSeedService } from '../../access';
import { PrismaAuditLogRepository, SYSTEM_AUDIT_ROW_CONTEXT } from '../../security-audit';
import { PrismaAccountRepository } from '../adapters/PrismaAccount.repository';
import { PrismaSessionRevocationRepository } from '../adapters/PrismaSessionRevocation.repository';
import type { AuditRecorder } from '../application/Identity.port';
import { SeedAccountService } from '../application/owner-setup/SeedAccount.service';
import { SessionRevocationService } from '../application/session/SessionRevocation.service';
import { TwoFactorResetService } from '../application/two-factor/TwoFactorReset.service';

/** The identity use cases the CLIs run, built without Nest. */
export interface IdentityCliUseCases {
  readonly twoFactorReset: TwoFactorResetService;
  readonly seedAccount: SeedAccountService;
  readonly roleSeed: RoleSeedService;
}

/** Wires the use cases on `prisma`; the audit repository needs no config. */
export function identityUseCasesOf(prisma: PrismaClient): IdentityCliUseCases {
  const accounts = new PrismaAccountRepository(prisma);
  const runner = new PrismaTransactionRunner(prisma, new NestAppLogger());
  const auditLog = new PrismaAuditLogRepository(prisma);
  const audit: AuditRecorder = {
    record: (unit, entry) => auditLog.write(unit, entry, SYSTEM_AUDIT_ROW_CONTEXT),
  };
  const sessions = new SessionRevocationService(
    new PrismaSessionRevocationRepository(),
    new Clock(),
  );
  return {
    twoFactorReset: new TwoFactorResetService(accounts, runner, sessions, audit),
    seedAccount: new SeedAccountService(accounts, runner, audit),
    roleSeed: roleSeedServiceOf(prisma),
  };
}

export interface IdentityCli extends IdentityCliUseCases {
  /** The connection the use cases run on, for callers that seed or inspect rows. */
  readonly prisma: PrismaClient;
  /** Closes the database connection the use cases run on. */
  close(): Promise<void>;
}

/** Opens its own connection for one CLI run. Call `close()` when done. */
export function openIdentityCli(config: Pick<IAppConfig, 'database'>): IdentityCli {
  const { prisma, close } = openPrisma(config.database);
  return { ...identityUseCasesOf(prisma), prisma, close };
}

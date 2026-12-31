import { createHmac, hkdfSync } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';

import { type IAppConfig } from '../../../config/AppConfig.setup';
import { APP_CONFIG } from '../../../config/Config.constants';
import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';
import type { AuditEntry, AuditRequestSnapshot, AuditRowContext } from '../domain/AuditActor.rules';
import { auditRowContextOf } from '../domain/AuditOrigin.rules';
import { AUDIT_EMAIL_HMAC, AUDIT_IP_HMAC } from '../domain/SecurityAudit.constants';

export const AUDIT_LOG_WRITER = Symbol('AUDIT_LOG_WRITER');
export const AUDIT_REQUEST_CONTEXT = Symbol('AUDIT_REQUEST_CONTEXT');

/** The context of the running request (SA-8); empty outside a request. */
export interface AuditRequestContext {
  run<T>(snapshot: AuditRequestSnapshot, next: () => T): T;
  current(): AuditRequestSnapshot | undefined;
  /** Keeps the current context for a function that runs later, e.g. a listener after the answer. */
  bind<Args extends unknown[], Result>(fn: (...args: Args) => Result): (...args: Args) => Result;
}

interface HmacKeySpec {
  readonly HKDF_DIGEST: string;
  readonly HKDF_INFO: string;
  readonly KEY_BYTES: number;
  readonly HMAC_ALGORITHM: string;
}

function derivedKeyOf(pepper: string | undefined, spec: HmacKeySpec): Buffer | undefined {
  if (pepper === undefined) return undefined;
  return Buffer.from(
    hkdfSync(
      spec.HKDF_DIGEST,
      Buffer.from(pepper, 'utf8'),
      Buffer.alloc(0),
      spec.HKDF_INFO,
      spec.KEY_BYTES,
    ),
  );
}

/** The only way an audit row is stored. Neither method opens a transaction. */
export interface AuditLogWriter {
  /** Inserts the row in the caller's transaction, so it commits with the change it records (D15). */
  write(unit: UnitOfWork, entry: AuditEntry, context: AuditRowContext): Promise<void>;
  /** Inserts the row on its own, for events with no write of their own. */
  writeStandalone(entry: AuditEntry, context: AuditRowContext): Promise<void>;
}

/**
 * D15 SecurityAuditService: always on, independent of activity tracking.
 * `record` writes inside the caller's transaction; `recordStandalone` is
 * for events with no write of their own (a failed sign-in or re-auth).
 */
@Injectable()
export class SecurityAuditService {
  private readonly emailKey: Buffer | undefined;
  private readonly ipKey: Buffer | undefined;

  constructor(
    @Inject(AUDIT_LOG_WRITER) private readonly writer: AuditLogWriter,
    @Inject(APP_CONFIG) config: IAppConfig,
    @Inject(AUDIT_REQUEST_CONTEXT) private readonly requestContext: AuditRequestContext,
  ) {
    const pepper = config.secrets.otpPepper;
    this.emailKey = derivedKeyOf(pepper, AUDIT_EMAIL_HMAC);
    this.ipKey = derivedKeyOf(pepper, AUDIT_IP_HMAC);
  }

  record(unit: UnitOfWork, entry: AuditEntry): Promise<void> {
    return this.writer.write(unit, entry, this.rowContextOf(entry));
  }

  recordStandalone(entry: AuditEntry): Promise<void> {
    return this.writer.writeStandalone(entry, this.rowContextOf(entry));
  }

  /**
   * Keyed HMAC (hex) of the normalized email, or null when OTP_PEPPER is
   * unset (development only; production requires it, D17).
   */
  emailHmac(email: string): string | null {
    if (this.emailKey === undefined) return null;
    return createHmac(AUDIT_EMAIL_HMAC.HMAC_ALGORITHM, this.emailKey)
      .update(email.trim().toLowerCase())
      .digest('hex');
  }

  /**
   * Keyed HMAC (hex) of the client IP, or null when OTP_PEPPER is unset. The
   * same key for every actor, so one address matches across rows (SA-10).
   */
  ipHashOf(ip: string): string | null {
    if (this.ipKey === undefined) return null;
    return createHmac(AUDIT_IP_HMAC.HMAC_ALGORITHM, this.ipKey).update(ip).digest('hex');
  }

  private rowContextOf(entry: AuditEntry): AuditRowContext {
    return auditRowContextOf(this.requestContext.current(), entry.actor);
  }
}

import {
  ANONYMOUS_ACTOR_ACTIONS,
  AUDIT_ACTIONS,
  AUDIT_AUTH_METHODS,
  LOGIN_FAILURE_REASONS,
  UNKNOWN_EMAIL_HASH_PREFIX_LENGTH,
} from '../domain/SecurityAudit.constants';
import { browserOf, type Browser } from '../domain/UserAgent.rules';

/** An audit row as stored, with the account and token its actor columns point to. */
export interface AuditLogRecord {
  readonly id: bigint;
  readonly createdAt: Date;
  readonly action: string;
  readonly actorType: 'account' | 'api_token' | 'system';
  readonly account: { readonly displayName: string; readonly roleName: string } | null;
  /** Name of the token in `metadata.tokenId`; null when the token no longer exists. */
  readonly tokenName: string | null;
  readonly subject: string | null;
  readonly targetId: string | null;
  readonly requestId: string | null;
  readonly origin: string | null;
  readonly authMethod: string | null;
  readonly failureReason: string | null;
  readonly userAgent: string | null;
  readonly ipHash: string | null;
  readonly changes: unknown;
  readonly metadata: unknown;
}

export type AuditLogActorView =
  | { readonly type: 'account'; readonly displayName: string; readonly roleName: string }
  /** A reviewer whose account the cleanup job removed, read from the session id its row holds (SA-16). */
  | { readonly type: 'reviewer_session'; readonly sessionId: string }
  | { readonly type: 'deleted_account' }
  /** A failed sign-in for an email no account has: there never was an actor row. */
  | { readonly type: 'unknown_email'; readonly emailHashPrefix?: string }
  /** A caller with no account (a rejected owner setup): there never was an actor row. */
  | { readonly type: 'anonymous' }
  | { readonly type: 'api_token'; readonly name: string | null }
  | { readonly type: 'system' };

export interface AuditLogView {
  readonly id: string;
  readonly createdAt: Date;
  readonly action: string;
  readonly actor: AuditLogActorView;
  readonly subject: string | null;
  readonly targetId: string | null;
  readonly requestId: string | null;
  readonly origin: string | null;
  readonly authMethod: string | null;
  readonly failureReason: string | null;
  readonly userAgent: string | null;
  readonly browser: Browser | null;
  readonly ipHash: string | null;
  readonly changes: unknown;
  readonly metadata: unknown;
}

/** One sign-in identity of the summary as stored: an account, an unknown email hash, or neither (a deleted account). */
export interface SignInSummaryRecord {
  readonly account: {
    readonly documentId: string;
    readonly displayName: string;
    readonly roleName: string;
  } | null;
  readonly emailHmac: string | null;
  readonly successCount: number;
  readonly failureCount: number;
  readonly failuresByReason: Readonly<Record<string, number>>;
  readonly methods: readonly string[];
  readonly lastSucceededAt: Date | null;
  readonly lastFailedAt: Date | null;
  readonly lastOrigin: string | null;
}

export interface SignInSummaryEntry {
  readonly actor: AuditLogActorView;
  /** The account's document id, the value of the `accountId` filter; null for an unknown email or a deleted account. */
  readonly accountId: string | null;
  readonly successCount: number;
  readonly failureCount: number;
  readonly failuresByReason: Readonly<Record<string, number>>;
  readonly methods: readonly string[];
  readonly lastSucceededAt: Date | null;
  readonly lastFailedAt: Date | null;
  readonly lastOrigin: string | null;
}

function isUnknownEmailLogin(record: AuditLogRecord): boolean {
  if (record.action !== AUDIT_ACTIONS.AUTH_LOGIN_FAILED) return false;
  if (record.failureReason === LOGIN_FAILURE_REASONS.UNKNOWN_ACCOUNT) return true;
  const { metadata } = record;
  return (
    typeof metadata === 'object' &&
    metadata !== null &&
    (metadata as Record<string, unknown>).reason === LOGIN_FAILURE_REASONS.UNKNOWN_ACCOUNT
  );
}

function actorViewOf(record: AuditLogRecord): AuditLogActorView {
  switch (record.actorType) {
    case 'system':
      return { type: 'system' };
    case 'api_token':
      return { type: 'api_token', name: record.tokenName };
    case 'account':
      if (record.account !== null) return { type: 'account', ...record.account };
      if (isUnknownEmailLogin(record)) return { type: 'unknown_email' };
      if (ANONYMOUS_ACTOR_ACTIONS.some((action) => action === record.action)) {
        return { type: 'anonymous' };
      }
      {
        const sessionId = reviewerSessionIdOf(record);
        return sessionId === null
          ? { type: 'deleted_account' }
          : { type: 'reviewer_session', sessionId };
      }
  }
}

function reviewerSessionIdOf(record: AuditLogRecord): string | null {
  return record.action === AUDIT_ACTIONS.REVIEWER_SESSION_CREATED
    ? record.targetId
    : metadataFieldOf(record, 'reviewerSessionId');
}

function metadataFieldOf(record: AuditLogRecord, field: string): string | null {
  const { metadata } = record;
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, unknown>)[field];
  return typeof value === 'string' ? value : null;
}

/** Second factor named in the metadata of an older row (`totp`, `email`). */
const OLD_SECOND_FACTOR_METHODS: Readonly<Record<string, string>> = {
  totp: AUDIT_AUTH_METHODS.PASSWORD_TOTP,
  email: AUDIT_AUTH_METHODS.PASSWORD_EMAIL_OTP,
};

/** SA-14: the column, else the metadata of an older row (`twoFactorMethod` on a success, `method` on a wrong code). */
function authMethodOf(record: AuditLogRecord): string | null {
  if (record.authMethod !== null) return record.authMethod;
  switch (record.action) {
    case AUDIT_ACTIONS.AUTH_LOGIN_SUCCEEDED: {
      const factor = metadataFieldOf(record, 'twoFactorMethod');
      return factor === null
        ? AUDIT_AUTH_METHODS.PASSWORD
        : (OLD_SECOND_FACTOR_METHODS[factor] ?? null);
    }
    case AUDIT_ACTIONS.TWO_FACTOR_VERIFY_FAILED: {
      const factor = metadataFieldOf(record, 'method');
      return factor === null ? null : (OLD_SECOND_FACTOR_METHODS[factor] ?? null);
    }
    case AUDIT_ACTIONS.AUTH_LOGIN_FAILED:
      return AUDIT_AUTH_METHODS.PASSWORD;
    default:
      return null;
  }
}

function failureReasonOf(record: AuditLogRecord): string | null {
  return record.failureReason ?? metadataFieldOf(record, 'reason');
}

export function summaryActorOf(record: SignInSummaryRecord): AuditLogActorView {
  if (record.account !== null) {
    const { displayName, roleName } = record.account;
    return { type: 'account', displayName, roleName };
  }
  if (record.emailHmac !== null) {
    return {
      type: 'unknown_email',
      emailHashPrefix: record.emailHmac.slice(0, UNKNOWN_EMAIL_HASH_PREFIX_LENGTH),
    };
  }
  return { type: 'deleted_account' };
}

export function viewOf(record: AuditLogRecord): AuditLogView {
  return {
    id: record.id.toString(),
    createdAt: record.createdAt,
    action: record.action,
    actor: actorViewOf(record),
    subject: record.subject,
    targetId: record.targetId,
    requestId: record.requestId,
    origin: record.origin,
    authMethod: authMethodOf(record),
    failureReason: failureReasonOf(record),
    userAgent: record.userAgent,
    browser: browserOf(record.userAgent),
    ipHash: record.ipHash,
    changes: record.changes,
    metadata: record.metadata,
  };
}

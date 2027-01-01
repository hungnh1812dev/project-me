import { MS_PER_HOUR, MS_PER_MINUTE } from '../../../common/constants/Time.constants';

/**
 * D15 security audit. Action names are `<domain>.<event>` in lower
 * snake case. Rows never hold field values or secrets: metadata carries
 * names only (field names, role slugs, a method, a purpose, a reason).
 */
export const AUDIT_ACTIONS = {
  AUTH_LOGIN_SUCCEEDED: 'auth.login_succeeded',
  AUTH_LOGIN_FAILED: 'auth.login_failed',
  /**
   * Sign-in requests refused before the password or code was looked at, counted
   * per minute and reason (SA-22; actor type system, written outside a
   * transaction). `metadata`: `count`.
   */
  AUTH_SIGN_IN_BLOCKED: 'auth.sign_in_blocked',
  AUTH_LOGOUT: 'auth.logout',
  /** A refresh token was rotated: the session is in use (SA-17); not a sign-in. */
  AUTH_REFRESHED: 'auth.refreshed',
  AUTH_REFRESH_REUSE_DETECTED: 'auth.refresh_reuse_detected',
  AUTH_OTP_ISSUED: 'auth.otp_issued',
  PASSWORD_RESET: 'password.reset',
  /** Invite accepted: the invited account set its first password. */
  PASSWORD_SET: 'password.set',
  PASSWORD_CHANGED: 'password.changed',
  PASSWORD_CHANGE_FAILED: 'password.change_failed',
  TWO_FACTOR_ENABLED: 'two_factor.enabled',
  TWO_FACTOR_DISABLED: 'two_factor.disabled',
  /** Wrong code at the second login step. */
  TWO_FACTOR_VERIFY_FAILED: 'two_factor.verify_failed',
  /** Wrong password or code while turning 2FA on or off. */
  TWO_FACTOR_MANAGE_FAILED: 'two_factor.manage_failed',
  /** `owner:reset-2fa` (actor_type system). */
  TWO_FACTOR_RESET_BY_OPERATOR: 'two_factor.reset_by_operator',
  /** The single owner was created (`channel`: setup_page; ADR 0005). */
  OWNER_CREATED: 'owner.created',
  /** Anonymous setup attempt refused (`SETUP_REJECTION_REASONS`). */
  OWNER_SETUP_REJECTED: 'owner.setup_rejected',
  /** Test account created by the smoke-only `seed:account` CLI (actor_type system; D1, D15). */
  ACCOUNT_SEEDED: 'account.seeded',
  ACCOUNT_INVITED: 'account.invited',
  ACCOUNT_UPDATED: 'account.updated',
  ACCOUNT_ROLE_CHANGED: 'account.role_changed',
  ACCOUNT_DISABLED: 'account.disabled',
  ACCOUNT_ENABLED: 'account.enabled',
  ACCOUNT_INVITE_RESENT: 'account.invite_resent',
  ACCOUNT_SESSIONS_REVOKED: 'account.sessions_revoked',
  ROLE_CREATED: 'role.created',
  ROLE_UPDATED: 'role.updated',
  ROLE_DELETED: 'role.deleted',
  ROLE_PERMISSIONS_REPLACED: 'role.permissions_replaced',
  API_TOKEN_CREATED: 'api_token.created',
  API_TOKEN_UPDATED: 'api_token.updated',
  API_TOKEN_REVOKED: 'api_token.revoked',
  MEDIA_DELETED: 'media.deleted',
  /** A library file's bytes were replaced in place (`metadata`: old and new sha256). */
  MEDIA_REPLACED: 'media.replaced',
  /** Owner turned reviewer access on or off (D15). */
  REVIEWER_SETTINGS_CHANGED: 'reviewer.settings_changed',
  /** A visitor started a reviewer session; actor = the new reviewer account. */
  REVIEWER_SESSION_CREATED: 'reviewer.session_created',
  /**
   * A reviewer session ended idle (reviewer RV-16; actor type system, same
   * transaction as the end). `metadata`: `reviewerSessionId`,
   * `idleTimeoutSeconds`, `endedBy` (`request` or `job`); no IP.
   */
  REVIEWER_IDLE_END: 'reviewer.idle_end',
  /**
   * A reviewer session ended other than idle (SA-16; same transaction as the
   * end). `metadata`: `reviewerSessionId`, `endedBy` (`left`, `replaced` or `switched_off`).
   */
  REVIEWER_SESSION_ENDED: 'reviewer.session_ended',
  /** Wrong password or code at a re-authentication (`purpose`, `reason`; ADR 0013). */
  AUTH_REAUTH_FAILED: 'auth.reauth_failed',
  /** The owner got a backup download link (`targetId` = file name; the URL is never stored). */
  BACKUP_DOWNLOAD_LINK_CREATED: 'backup.download_link_created',
  /**
   * One document read or refused request of a reviewer (SA-4; written outside a transaction).
   * `metadata`: `reviewerSessionId`, `method`, `routePattern`, `status`.
   */
  REVIEWER_REQUEST: 'reviewer.request',
  /** The owner purged a time range (SA-6). `metadata`: `from`, `to`, `deletedCount`. */
  AUDIT_LOG_PURGED: 'audit_log.purged',
  /**
   * The retention job deleted rows (SA-5; actor type system, written outside a
   * transaction). `metadata`: `retentionDays`, `deletedCount`.
   */
  AUDIT_LOG_RETENTION_PURGED: 'audit_log.retention_purged',
} as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS];

/**
 * Actions written with no actor at all, shown as `anonymous` (SA-2); a future
 * action written for an anonymous caller is added here.
 */
export const ANONYMOUS_ACTOR_ACTIONS: readonly AuditAction[] = [AUDIT_ACTIONS.OWNER_SETUP_REJECTED];

/** `audit_logs.origin` (SA-9): where the request came from. */
export const AUDIT_ORIGINS = {
  ADMIN: 'admin',
  WEB: 'web',
  API: 'api',
  /** A job or CLI: no request. */
  SYSTEM: 'system',
} as const;

export type AuditOrigin = (typeof AUDIT_ORIGINS)[keyof typeof AUDIT_ORIGINS];

/** `audit_logs.auth_method` (SA-11). */
export const AUDIT_AUTH_METHODS = {
  /** No second factor, and every failed first step. */
  PASSWORD: 'password',
  PASSWORD_TOTP: 'password_totp',
  PASSWORD_EMAIL_OTP: 'password_email_otp',
  REVIEWER_PASS: 'reviewer_pass',
} as const;

export type AuditAuthMethod = (typeof AUDIT_AUTH_METHODS)[keyof typeof AUDIT_AUTH_METHODS];

/** Count key of a failure row that holds no reason (an older row), in the sign-in summary (SA-12). */
export const UNKNOWN_FAILURE_REASON = 'unknown';

/** Hash characters shown for an unknown email in the sign-in summary (SA-12). */
export const UNKNOWN_EMAIL_HASH_PREFIX_LENGTH = 8;

/** `audit_logs.failure_reason` (SA-11); the metadata `reason` sets below take their values from it. */
export const AUDIT_FAILURE_REASONS = {
  /** No account with this email: actor_id null, email only as a keyed HMAC. */
  UNKNOWN_ACCOUNT: 'unknown_account',
  /** Invited account that has not set a password yet. */
  NO_PASSWORD: 'no_password',
  BAD_PASSWORD: 'bad_password',
  /** Right password, but the account is disabled, invited or deleted. */
  NOT_ACTIVE: 'not_active',
  BAD_CODE: 'bad_code',
  BAD_TOKEN: 'bad_token',
  CLOSED: 'closed',
  /** Right setup token, but the other values are not valid. */
  INVALID_BODY: 'invalid_body',
  /** Right setup token, but an account already has the email. */
  EMAIL_TAKEN: 'email_taken',
  /** A rate limit refused the sign-in (SA-22). */
  RATE_LIMITED: 'rate_limited',
  /** The human check refused the sign-in (SA-22, D25). */
  HUMAN_CHECK_FAILED: 'human_check_failed',
} as const;

export type AuditFailureReason = (typeof AUDIT_FAILURE_REASONS)[keyof typeof AUDIT_FAILURE_REASONS];

/** `failure_reason` of `auth.sign_in_blocked`. */
export type SignInBlockReason =
  typeof AUDIT_FAILURE_REASONS.RATE_LIMITED | typeof AUDIT_FAILURE_REASONS.HUMAN_CHECK_FAILED;

/** Request header the web BFF sets with `WEB_BFF_PROOF_SECRET` on its cms-api calls (SA-15). */
export const WEB_BFF_PROOF_HEADER = 'x-web-bff-proof';

/** `audit_logs.user_agent` is cut to this many characters (SA-10). */
export const AUDIT_USER_AGENT_MAX_LENGTH = 512;

/** `changes[].before` / `after` for a value that is not stored (SA-13). */
export const AUDIT_REDACTED = 'redacted';

/** `auth.login_failed` metadata `reason`: a fixed set, nothing else. */
export const LOGIN_FAILURE_REASONS = {
  UNKNOWN_ACCOUNT: AUDIT_FAILURE_REASONS.UNKNOWN_ACCOUNT,
  NO_PASSWORD: AUDIT_FAILURE_REASONS.NO_PASSWORD,
  BAD_PASSWORD: AUDIT_FAILURE_REASONS.BAD_PASSWORD,
  NOT_ACTIVE: AUDIT_FAILURE_REASONS.NOT_ACTIVE,
} as const;

export type LoginFailureReason = (typeof LOGIN_FAILURE_REASONS)[keyof typeof LOGIN_FAILURE_REASONS];

/** `owner.created` metadata `channel`. */
export const OWNER_CREATED_CHANNELS = {
  SETUP_PAGE: 'setup_page',
} as const;

export type OwnerCreatedChannel =
  (typeof OWNER_CREATED_CHANNELS)[keyof typeof OWNER_CREATED_CHANNELS];

/** `account.seeded` metadata `channel`. */
export const ACCOUNT_SEEDED_CHANNEL = 'cli_seed';

/** `owner.setup_rejected` metadata `reason`: a fixed set, nothing else. */
export const SETUP_REJECTION_REASONS = {
  BAD_TOKEN: AUDIT_FAILURE_REASONS.BAD_TOKEN,
  CLOSED: AUDIT_FAILURE_REASONS.CLOSED,
  INVALID_BODY: AUDIT_FAILURE_REASONS.INVALID_BODY,
  EMAIL_TAKEN: AUDIT_FAILURE_REASONS.EMAIL_TAKEN,
} as const;

export type SetupRejectionReason =
  (typeof SETUP_REJECTION_REASONS)[keyof typeof SETUP_REJECTION_REASONS];

/** `reason` of a failed re-authentication (password change, 2FA on/off). */
export const REAUTH_FAILURE_REASONS = {
  BAD_PASSWORD: AUDIT_FAILURE_REASONS.BAD_PASSWORD,
  BAD_CODE: AUDIT_FAILURE_REASONS.BAD_CODE,
} as const;

/** `purpose` of `auth.reauth_failed`: the sensitive action a re-authentication guards. */
export const REAUTH_PURPOSES = {
  BACKUP_DOWNLOAD: 'backup_download',
  /** The owner purge of audit rows (SA-6). */
  AUDIT_LOG_PURGE: 'audit_log_purge',
} as const;

/** Page size of the audit-log list (SA-2). */
export const AUDIT_LOG_PAGE = {
  DEFAULT_SIZE: 20,
  MAX_SIZE: 100,
} as const;

/** Retention sweep (SA-5): rows deleted per statement, and how often the sweep runs. */
export const AUDIT_LOG_RETENTION_BATCH_SIZE = 500;
export const AUDIT_LOG_RETENTION_INTERVAL_MS = MS_PER_HOUR;

/** How often the blocked sign-in counts are stored: at most one row per reason each time (SA-22). */
export const BLOCKED_SIGN_INS_INTERVAL_MS = MS_PER_MINUTE;

/** `operation` of `two_factor.manage_failed`. */
export const TWO_FACTOR_OPERATIONS = {
  ENABLE: 'enable',
  DISABLE: 'disable',
} as const;

/**
 * Keyed HMAC of a normalized email for `auth.login_failed` with an unknown
 * account: repeated attempts on one address can be linked without
 * storing the address. The key is derived from OTP_PEPPER with HKDF under
 * its own `info`, so it never equals the OTP key (no new env key).
 */
export const AUDIT_EMAIL_HMAC = {
  HKDF_DIGEST: 'sha256',
  HKDF_INFO: 'abyss/audit-email/v1',
  KEY_BYTES: 32,
  HMAC_ALGORITHM: 'sha256',
} as const;

/**
 * Keyed HMAC of the client IP for `audit_logs.ip_hash` (SA-10). Same HKDF
 * derivation from OTP_PEPPER as the email key, under its own `info`.
 */
export const AUDIT_IP_HMAC = {
  HKDF_DIGEST: 'sha256',
  HKDF_INFO: 'abyss/audit-ip/v1',
  KEY_BYTES: 32,
  HMAC_ALGORITHM: 'sha256',
} as const;

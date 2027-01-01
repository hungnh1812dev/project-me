import {
  MS_PER_HOUR,
  MS_PER_MINUTE,
  MS_PER_SECOND,
} from '../../../common/constants/Time.constants';
import { REVIEWER_ACCESS_TOKEN_TTL_SECONDS } from '../../identity';

/** The reviewer access token lifetime; identity owns it. A seat outlives the last token by the release delay. */
export const REVIEWER_ACCESS_TOKEN_TTL_MS = REVIEWER_ACCESS_TOKEN_TTL_SECONDS * MS_PER_SECOND;

/**
 * A request with a signed but refused reviewer token (expired or revoked) is recorded
 * (SA-4) only up to one token lifetime past its expiry, and at most `maxHits` rows per
 * reviewer session per window.
 */
export const REVIEWER_REFUSED_TOKEN_RECORDING = {
  MAX_AGE_PAST_EXPIRY_MS: REVIEWER_ACCESS_TOKEN_TTL_MS,
  LIMIT_NAME: 'reviewer:refused-token',
  MAX_HITS: 10,
  WINDOW_MS: MS_PER_MINUTE,
} as const;

/**
 * Rows of a valid reviewer request (a guard reviewer actor, a signed token the account checks
 * still accept, a valid pass; SA-4): at most `MAX_HITS` per reviewer session per window.
 * The refused-token limit above is separate and lower.
 */
export const REVIEWER_VALID_ACTIVITY_RECORDING = {
  LIMIT_NAME: 'reviewer:valid-activity',
  MAX_HITS: 150,
  WINDOW_MS: MS_PER_MINUTE,
} as const;

/** The pass lasts 48 h from the entry and never slides (canonical "Reviewer session", RV-3). */
export const REVIEWER_PASS_TTL_MS = 48 * MS_PER_HOUR;
/** The pass value: 32 random bytes, base64url; only its SHA-256 hex is stored. */
export const REVIEWER_PASS_BYTES = 32;
/** Host-only, on the reviewer routes only (D14, D30). `Path` is built from the API prefix by the http layer. */
export const REVIEWER_PASS_COOKIE = {
  NAME: '__Secure-abyss_reviewer',
  HTTP_ONLY: true,
  SECURE: true,
  SAME_SITE: 'strict',
} as const;

/** Reviewer seats (RV-5, canonical "Reviewer session" row): at once, and per IP HMAC. */
export const REVIEWER_MAX_SEATS = 5;
export const REVIEWER_MAX_SEATS_PER_IP = 2;
/** A seat frees this long after its session ended (not idle: an idle end frees it at the idle moment). */
export const REVIEWER_SEAT_RELEASE_DELAY_MS = 5 * MS_PER_MINUTE;
/** A reviewer session with no request for this long ends idle (RV-16, D32); the idle moment is `last_active_at` plus this. */
export const REVIEWER_IDLE_TIMEOUT_MS = 5 * MS_PER_MINUTE;
/** What cms-admin is told as `idleTimeoutSeconds` (entry and pass renewal answers). */
export const REVIEWER_IDLE_TIMEOUT_SECONDS = REVIEWER_IDLE_TIMEOUT_MS / MS_PER_SECOND;
/** How often the idle job ends the sessions past their idle moment. */
export const REVIEWER_IDLE_SWEEP_INTERVAL_MS = MS_PER_MINUTE;
/** At most this many sessions are ended idle per job run; the next run takes the rest. */
export const REVIEWER_IDLE_SWEEP_BATCH_SIZE = 100;

/** `reviewer_sessions.end_reason` values; null means any other end (leave, replaced, switch-off). */
export const REVIEWER_END_REASONS = { IDLE: 'idle' } as const;
export type ReviewerEndReason = (typeof REVIEWER_END_REASONS)[keyof typeof REVIEWER_END_REASONS];

/** What ended an idle session, kept in the `reviewer.idle_end` row (RV-16). */
export const REVIEWER_IDLE_ENDED_BY = { REQUEST: 'request', JOB: 'job' } as const;
export type ReviewerIdleEndedBy =
  (typeof REVIEWER_IDLE_ENDED_BY)[keyof typeof REVIEWER_IDLE_ENDED_BY];

/** What ended a session other than idle, kept in the `reviewer.session_ended` row (SA-16). */
export const REVIEWER_SESSION_ENDED_BY = {
  LEFT: 'left',
  REPLACED: 'replaced',
  SWITCHED_OFF: 'switched_off',
} as const;
export type ReviewerSessionEndedBy =
  (typeof REVIEWER_SESSION_ENDED_BY)[keyof typeof REVIEWER_SESSION_ENDED_BY];

/** The device id inside the pass: 128 random bits per entry without a live pass (RV-4). */
export const REVIEWER_DEVICE_ID_BYTES = 16;

/** Who the visitor says they are (RV-2); stored in `reviewer_sessions.visitor_role`. The labels are cms-admin's. */
export const REVIEWER_VISITOR_ROLES = [
  'recruiter',
  'talent-sourcer',
  'hiring-manager',
  'developer',
  'client',
  'visitor',
] as const;
export type ReviewerVisitorRole = (typeof REVIEWER_VISITOR_ROLES)[number];

/** Limits of the optional entry note (RV-2): visible text after sanitising, and the stored HTML. */
export const REVIEWER_NOTE_LIMITS = {
  TEXT_MAX_LENGTH: 500,
  HTML_MAX_LENGTH: 2_000,
} as const;

/** Ephemeral reviewer accounts get an address nobody can receive mail on (RFC 6761). */
export const REVIEWER_ACCOUNT = {
  EMAIL_PREFIX: 'reviewer-',
  EMAIL_DOMAIN: 'reviewer.invalid',
  DISPLAY_NAME: 'Reviewer',
  /**
   * `accounts.token_version` a session is created with (the column default).
   * Switching off bumps it, so any other value means the session was revoked.
   */
  INITIAL_TOKEN_VERSION: 1,
} as const;

export const REVIEWER_ERROR_CODES = {
  /** Reviewer access is switched off by the owner. */
  DISABLED: 'REVIEWER_DISABLED',
  /** Turnstile or the IP key is not configured. */
  UNAVAILABLE: 'REVIEWER_UNAVAILABLE',
  IP_LIMITED: 'REVIEWER_IP_LIMITED',
  CAPACITY_REACHED: 'REVIEWER_CAPACITY_REACHED',
  /** The deploy switch REVIEWER_FEATURE_ENABLED is off (ADR 0014); no owner toggle can change it. */
  FEATURE_OFF: 'REVIEWER_FEATURE_OFF',
  /** Pass missing, unknown, ended, past 48 h, from another IP or browser, or access switched off. */
  PASS_INVALID: 'REVIEWER_PASS_INVALID',
} as const;

export const REVIEWER_ERROR_MESSAGES = {
  DISABLED: 'Reviewer access is not enabled.',
  UNAVAILABLE: 'Reviewer access is temporarily unavailable.',
  IP_LIMITED: 'A reviewer session was already started from this address.',
  CAPACITY_REACHED: 'Too many reviewer sessions are active. Try again later.',
  FEATURE_OFF: 'Reviewer access is turned off on this server.',
  PASS_INVALID: 'The reviewer pass is not valid.',
} as const;

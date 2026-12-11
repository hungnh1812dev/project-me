import { MS_PER_MINUTE, MS_PER_SECOND } from '../../../common/constants/Time.constants';
import { REVIEWER_SESSION_TTL_SECONDS } from '../../identity';

/** The session row ends when the access token does; identity owns the lifetime. */
export const REVIEWER_SESSION_TTL_MS = REVIEWER_SESSION_TTL_SECONDS * MS_PER_SECOND;

/** Reviewer seats (RV-5, canonical "Reviewer session" row): at once, and per IP HMAC. */
export const REVIEWER_MAX_SEATS = 5;
export const REVIEWER_MAX_SEATS_PER_IP = 2;
/** A seat frees this long after its session ended or its last access token expired. */
export const REVIEWER_SEAT_RELEASE_DELAY_MS = 5 * MS_PER_MINUTE;
/** The device id inside the pass: 128 random bits per entry without a live pass (RV-4). */
export const REVIEWER_DEVICE_ID_BYTES = 16;

/** Limits of the entry note (RV-1): visible text after sanitising, and the stored HTML. */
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
} as const;

export const REVIEWER_ERROR_MESSAGES = {
  DISABLED: 'Reviewer access is not enabled.',
  UNAVAILABLE: 'Reviewer access is temporarily unavailable.',
  IP_LIMITED: 'A reviewer session was already started from this address.',
  CAPACITY_REACHED: 'Too many reviewer sessions are active. Try again later.',
  FEATURE_OFF: 'Reviewer access is turned off on this server.',
} as const;

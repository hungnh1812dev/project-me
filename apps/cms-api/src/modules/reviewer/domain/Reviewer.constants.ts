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

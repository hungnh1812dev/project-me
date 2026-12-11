import { createHash } from 'node:crypto';

import { MS_PER_SECOND } from '../../../common/constants/Time.constants';
import {
  DOMAIN_ERROR_KINDS,
  DomainError,
  type DomainErrorKind,
} from '../../../common/errors/Domain.errors';
import type { PageMeta } from '../../../common/validation/SharedSchemas.rules';
import {
  REVIEWER_ACCOUNT,
  REVIEWER_ERROR_CODES,
  REVIEWER_ERROR_MESSAGES,
  REVIEWER_MAX_SEATS,
  REVIEWER_MAX_SEATS_PER_IP,
  REVIEWER_SEAT_RELEASE_DELAY_MS,
  REVIEWER_SESSION_TTL_MS,
} from './Reviewer.constants';

/** What the seat rules read of a stored session. */
export interface ReviewerSeatSession {
  readonly id: number;
  readonly ipHmac: string;
  readonly reviewerKey: string | null;
  readonly endedAt: Date | null;
  readonly lastActiveAt: Date;
}

/** Outcome of an admitted entry: the held sessions of the same reviewer, which the new one replaces. */
export interface ReviewerAdmission {
  readonly replacedSessionIds: readonly number[];
}

export interface ReviewerStatusView {
  readonly enabled: boolean;
}

/** `GET /reviewer/status`: `isOpen` is true when an entry can succeed now (toggle on, Turnstile and IP key configured). */
export interface ReviewerEntryStatusView extends ReviewerStatusView {
  readonly isOpen: boolean;
}

/** 201 body: the 24 h access token (no refresh token, no cookie). */
export interface CreatedReviewerSessionView {
  readonly accessToken: string;
  readonly expiresAt: string;
}

/** `GET /reviewer/sessions` item. The IP (even hashed) is never returned. */
export interface ReviewerSessionView {
  /** The ephemeral reviewer account's `document_id`. */
  readonly id: string;
  /** Rows of the old entry form only. */
  readonly visitorRole: string | null;
  readonly purposeTags: readonly string[];
  /** Plain text of old rows: render as text, never as HTML. */
  readonly notes: string | null;
  /** Sanitised rich text: render through the read-only rich text, never as raw HTML. */
  readonly noteHtml: string | null;
  readonly userAgent: string | null;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly active: boolean;
}

export interface ReviewerSessionPage {
  readonly data: ReviewerSessionView[];
  readonly meta: PageMeta;
}

/** One reviewer: the IP, the browser and the device id kept in the pass (RV-4). */
export function reviewerKeyOf(parts: { ipHmac: string; uaHmac: string; deviceId: string }): string {
  return createHash('sha256')
    .update(JSON.stringify([parts.ipHmac, parts.uaHmac, parts.deviceId]))
    .digest('hex');
}

/** When the seat frees: after the end plus the delay, or after the last access token expired plus the delay. */
export function seatReleaseAtOf(session: ReviewerSeatSession): number {
  return session.endedAt !== null
    ? session.endedAt.getTime() + REVIEWER_SEAT_RELEASE_DELAY_MS
    : session.lastActiveAt.getTime() + REVIEWER_SESSION_TTL_MS + REVIEWER_SEAT_RELEASE_DELAY_MS;
}

export function seatsHeldAt<T extends ReviewerSeatSession>(
  sessions: readonly T[],
  nowMs: number,
): T[] {
  return sessions.filter((session) => seatReleaseAtOf(session) > nowMs);
}

export function seatsHeldByIp<T extends ReviewerSeatSession>(
  held: readonly T[],
  ipHmac: string,
): T[] {
  return held.filter((session) => session.ipHmac === ipHmac);
}

/** Seconds until the first of these seats frees; at least 1, so `Retry-After` is never 0. */
export function retryAfterSecondsOf(held: readonly ReviewerSeatSession[], nowMs: number): number {
  const firstReleaseAt = Math.min(...held.map(seatReleaseAtOf));
  return Math.max(1, Math.ceil((firstReleaseAt - nowMs) / MS_PER_SECOND));
}

/**
 * Admits an entry or refuses it with a 429. The same reviewer key with a held
 * seat keeps its seat (the old session ends); else the per-IP cap, then the
 * total cap.
 */
export function admitReviewerEntry(input: {
  sessions: readonly ReviewerSeatSession[];
  ipHmac: string;
  reviewerKey: string;
  nowMs: number;
}): ReviewerAdmission {
  const held = seatsHeldAt(input.sessions, input.nowMs);
  const replaced = held.filter((session) => session.reviewerKey === input.reviewerKey);
  if (replaced.length > 0) return { replacedSessionIds: replaced.map((session) => session.id) };

  const sameIp = seatsHeldByIp(held, input.ipHmac);
  if (sameIp.length >= REVIEWER_MAX_SEATS_PER_IP) {
    throw reviewerIpLimited(retryAfterSecondsOf(sameIp, input.nowMs));
  }
  if (held.length >= REVIEWER_MAX_SEATS) {
    throw reviewerCapacityReached(retryAfterSecondsOf(held, input.nowMs));
  }
  return { replacedSessionIds: [] };
}

/** Not expired, and not revoked by a switch-off (`token_version` bumped). */
export function isReviewerSessionActive(
  session: { expiresAt: Date; accountTokenVersion: number },
  nowMs: number,
): boolean {
  return (
    session.expiresAt.getTime() > nowMs &&
    session.accountTokenVersion === REVIEWER_ACCOUNT.INITIAL_TOKEN_VERSION
  );
}

/** 429 with the seconds until a seat of the visitor's address frees. */
export function reviewerIpLimited(retryAfterSeconds: number): DomainError {
  return new DomainError({
    kind: DOMAIN_ERROR_KINDS.RATE_LIMITED,
    errorCode: REVIEWER_ERROR_CODES.IP_LIMITED,
    message: REVIEWER_ERROR_MESSAGES.IP_LIMITED,
    retryAfterSeconds,
  });
}

function refusal(kind: DomainErrorKind, code: keyof typeof REVIEWER_ERROR_CODES) {
  return new DomainError({
    kind,
    errorCode: REVIEWER_ERROR_CODES[code],
    message: REVIEWER_ERROR_MESSAGES[code],
  });
}

/** 403: the owner has switched reviewer access off. */
export const reviewerDisabled = (): DomainError =>
  refusal(DOMAIN_ERROR_KINDS.FORBIDDEN, 'DISABLED');

/** 404: the deploy switch REVIEWER_FEATURE_ENABLED is off (ADR 0014). */
export const reviewerFeatureOff = (): DomainError =>
  refusal(DOMAIN_ERROR_KINDS.NOT_FOUND, 'FEATURE_OFF');

/** 503: Turnstile or the IP key is not configured. */
export const reviewerUnavailable = (): DomainError =>
  refusal(DOMAIN_ERROR_KINDS.UNAVAILABLE, 'UNAVAILABLE');

/** 429 with the seconds until the first seat frees. */
export function reviewerCapacityReached(retryAfterSeconds: number): DomainError {
  return new DomainError({
    kind: DOMAIN_ERROR_KINDS.RATE_LIMITED,
    errorCode: REVIEWER_ERROR_CODES.CAPACITY_REACHED,
    message: REVIEWER_ERROR_MESSAGES.CAPACITY_REACHED,
    retryAfterSeconds,
  });
}

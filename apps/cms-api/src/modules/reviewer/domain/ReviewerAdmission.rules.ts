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
  REVIEWER_END_REASONS,
  REVIEWER_ERROR_CODES,
  REVIEWER_ERROR_MESSAGES,
  REVIEWER_IDLE_TIMEOUT_MS,
  REVIEWER_MAX_SEATS,
  REVIEWER_MAX_SEATS_PER_IP,
  REVIEWER_SEAT_RELEASE_DELAY_MS,
} from './Reviewer.constants';

/** What the seat rules read of a stored session. */
export interface ReviewerSeatSession {
  readonly id: number;
  readonly ipHmac: string;
  readonly reviewerKey: string | null;
  readonly endedAt: Date | null;
  readonly endReason: string | null;
  readonly seatReleasedAt: Date | null;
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

/** Body of the entry and of a renewal: the 15-minute access token (no refresh token). */
export interface CreatedReviewerSessionView {
  readonly accessToken: string;
  readonly expiresAt: string;
  /** Names of the subjects the reviewer role may read, so the console shows only those views (RV-6). */
  readonly readableSubjects: readonly string[];
  /** The idle length in seconds (RV-16): the console counts its own check against it; the value lives here only. */
  readonly idleTimeoutSeconds: number;
}

/** An entry's result: the body, and the pass value the controller puts in the cookie (never in the body). */
export interface CreatedReviewerSession extends CreatedReviewerSessionView {
  readonly passValue: string;
}

/** What the pass rules read of the session a pass belongs to. */
export interface ReviewerPassSession {
  readonly endedAt: Date | null;
  readonly endReason: string | null;
  readonly lastActiveAt: Date;
  readonly expiresAt: Date;
  readonly ipHmac: string;
  readonly uaHmac: string | null;
  readonly accountTokenVersion: number;
}

/** `GET /reviewer/sessions` item. Never the IP (even hashed), the user agent HMAC, the reviewer key or the pass hash. */
export interface ReviewerSessionView {
  /** The ephemeral reviewer account's `document_id`. */
  readonly id: string;
  /** Sanitised rich text: render through the read-only rich text, never as raw HTML. Null when the visitor wrote none and on old rows. */
  readonly note: string | null;
  /** One of `REVIEWER_VISITOR_ROLES`; free text of the old entry form or null on old rows. */
  readonly visitorRole: string | null;
  /** Rows of the old entry form only. */
  readonly purposeTags: readonly string[];
  /** Plain text of old rows: render as text, never as HTML. */
  readonly notes: string | null;
  readonly userAgent: string | null;
  readonly createdAt: string;
  /** The pass end (48 h from the entry). */
  readonly expiresAt: string;
  readonly endedAt: string | null;
  readonly holdsSeat: boolean;
}

/** `meta` of the owner log: the seats held now, over every session, out of the maximum. */
export interface ReviewerSessionPageMeta extends PageMeta {
  readonly seatsInUse: number;
  readonly maxSeats: number;
}

export interface ReviewerSessionPage {
  readonly data: ReviewerSessionView[];
  readonly meta: ReviewerSessionPageMeta;
}

/** One reviewer: the IP, the browser and the device id kept in the pass (RV-4). */
export function reviewerKeyOf(parts: { ipHmac: string; uaHmac: string; deviceId: string }): string {
  return createHash('sha256')
    .update(JSON.stringify([parts.ipHmac, parts.uaHmac, parts.deviceId]))
    .digest('hex');
}

/** The moment a session with no request since `lastActiveAt` ends idle (RV-16). */
export function idleMomentOf(lastActiveAt: Date): number {
  return lastActiveAt.getTime() + REVIEWER_IDLE_TIMEOUT_MS;
}

/** Is the session still open but past its idle moment (the end has not been written yet)? */
export function isReviewerSessionIdle(
  session: Pick<ReviewerSeatSession, 'endedAt' | 'lastActiveAt'>,
  nowMs: number,
): boolean {
  return session.endedAt === null && idleMomentOf(session.lastActiveAt) <= nowMs;
}

/**
 * When the seat frees: at `seatReleasedAt` when set; at the idle moment for an idle end or a
 * session still open (an idle pass cannot come back, RV-5); else the end plus the release delay.
 */
export function seatReleaseAtOf(
  session: Pick<ReviewerSeatSession, 'endedAt' | 'endReason' | 'seatReleasedAt' | 'lastActiveAt'>,
): number {
  if (session.seatReleasedAt !== null) return session.seatReleasedAt.getTime();
  if (session.endedAt === null) return idleMomentOf(session.lastActiveAt);
  return session.endReason === REVIEWER_END_REASONS.IDLE
    ? session.endedAt.getTime()
    : session.endedAt.getTime() + REVIEWER_SEAT_RELEASE_DELAY_MS;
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

/** A pass works while its session is not ended, not idle, not past 48 h, not revoked, and the IP and browser are the entry's. */
export function isReviewerPassUsable(
  session: ReviewerPassSession,
  caller: { ipHmac: string; uaHmac: string },
  nowMs: number,
): boolean {
  return (
    session.endedAt === null &&
    !isReviewerSessionIdle(session, nowMs) &&
    session.expiresAt.getTime() > nowMs &&
    session.accountTokenVersion === REVIEWER_ACCOUNT.INITIAL_TOKEN_VERSION &&
    session.ipHmac === caller.ipHmac &&
    session.uaHmac === caller.uaHmac
  );
}

/**
 * A pass of this IP and browser, inside its 48 h, whose session ended idle or sits past its
 * idle moment (RV-16): the renewal answers `REVIEWER_SESSION_IDLE` instead of the plain refusal.
 */
export function isReviewerPassIdle(
  session: ReviewerPassSession,
  caller: { ipHmac: string; uaHmac: string },
  nowMs: number,
): boolean {
  const isIdle =
    session.endReason === REVIEWER_END_REASONS.IDLE || isReviewerSessionIdle(session, nowMs);
  return (
    isIdle &&
    session.expiresAt.getTime() > nowMs &&
    session.ipHmac === caller.ipHmac &&
    session.uaHmac === caller.uaHmac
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

/** 401: every pass refusal looks the same, so a probe learns nothing; the caller clears the cookie. */
export const reviewerPassInvalid = (): DomainError =>
  refusal(DOMAIN_ERROR_KINDS.UNAUTHENTICATED, 'PASS_INVALID');

/** 429 with the seconds until the first seat frees. */
export function reviewerCapacityReached(retryAfterSeconds: number): DomainError {
  return new DomainError({
    kind: DOMAIN_ERROR_KINDS.RATE_LIMITED,
    errorCode: REVIEWER_ERROR_CODES.CAPACITY_REACHED,
    message: REVIEWER_ERROR_MESSAGES.CAPACITY_REACHED,
    retryAfterSeconds,
  });
}

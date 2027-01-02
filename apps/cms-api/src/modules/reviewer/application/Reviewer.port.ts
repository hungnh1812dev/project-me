import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';
import type { ReviewerVisitorRole } from '../domain/Reviewer.constants';
import type { ReviewerPassSession, ReviewerSeatSession } from '../domain/ReviewerAdmission.rules';

/** DI token of the settings and session store. */
export const REVIEWER_REPOSITORY = Symbol('REVIEWER_REPOSITORY');
/** DI token of the reviewer account and role store. */
export const REVIEWER_ACCOUNT_GATEWAY = Symbol('REVIEWER_ACCOUNT_GATEWAY');
/** DI token of the deploy switch REVIEWER_FEATURE_ENABLED (`boolean`, ADR 0014). */
export const IS_REVIEWER_FEATURE_ENABLED = Symbol('IS_REVIEWER_FEATURE_ENABLED');
/** DI token of the key behind the visitor-IP HMAC (`Buffer | undefined`). */
export const REVIEWER_IP_KEY = Symbol('REVIEWER_IP_KEY');

export interface NewReviewerSession {
  readonly accountId: number;
  readonly visitorRole: ReviewerVisitorRole;
  readonly noteHtml: string | null;
  readonly ipHmac: string;
  readonly uaHmac: string;
  readonly reviewerKey: string;
  /** SHA-256 hex of the pass cookie value. */
  readonly passHash: string;
  readonly userAgent: string | null;
  readonly createdAt: Date;
  readonly expiresAt: Date;
}

/** A stored session joined with its account's public id and token version. */
export interface ReviewerSessionRecord extends Pick<
  ReviewerSeatSession,
  'endedAt' | 'endReason' | 'seatReleasedAt' | 'lastActiveAt'
> {
  readonly visitorRole: string | null;
  readonly purposeTags: readonly string[];
  readonly notes: string | null;
  readonly noteHtml: string | null;
  readonly userAgent: string | null;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly accountDocumentId: string;
}

/** The session a pass hash belongs to, with what the renewal needs of its account. */
export interface ReviewerPassRecord extends ReviewerPassSession {
  readonly id: number;
  readonly reviewerKey: string | null;
  readonly accountId: number;
  readonly accountDocumentId: string;
  readonly policyVersion: number;
}

export interface ReviewerSessionRecordPage {
  readonly total: number;
  readonly rows: readonly ReviewerSessionRecord[];
  /** Every session that may still hold a seat (not only this page), for the seat count. */
  readonly seatCandidates: readonly ReviewerSeatSession[];
}

/** The new reviewer account and the role policy version its token carries. */
export interface CreatedReviewerAccount {
  readonly id: number;
  readonly documentId: string;
  readonly tokenVersion: number;
  readonly policyVersion: number;
}

/** A session the idle end just closed, with the account whose tokens must die. */
export interface EndedReviewerSession {
  /** The audit rows name a session by its account's document id, like `reviewer.request` (SA-4). */
  readonly accountDocumentId: string;
  readonly accountId: number;
}

/** Reviewer settings (the owner's toggle) and visitor sessions. A `unit` joins the caller's transaction. */
export interface ReviewerRepository {
  isEnabled(): Promise<boolean>;
  /** Reads the toggle under `FOR SHARE`: a concurrent switch-off waits for this commit. */
  isEnabledSharedLock(unit: UnitOfWork): Promise<boolean>;
  saveEnabled(unit: UnitOfWork, enabled: boolean, updatedByAccountId: number): Promise<void>;
  /** Serialises session creation, so the seat counts are exact. */
  lockSessionCreation(unit: UnitOfWork): Promise<void>;
  /** Sessions that may still hold a seat at `nowMs` (the rules decide exactly). */
  findSeatCandidates(nowMs: number, unit: UnitOfWork): Promise<ReviewerSeatSession[]>;
  /**
   * Sets `ended_at` of the sessions still open (real end times stay): their seats free after the
   * release delay. Returns the ones it ended, so each end is audited once (SA-16).
   */
  endSessions(
    unit: UnitOfWork,
    sessionIds: readonly number[],
    endedAt: Date,
  ): Promise<readonly EndedReviewerSession[]>;
  /** Frees the seats of these sessions at `at`, without the release delay (RV-4: a replaced session gives its seat to the new one). */
  releaseSeats(unit: UnitOfWork, sessionIds: readonly number[], at: Date): Promise<void>;
  /** Owner switch-off: ends the open sessions at `at` (real end times stay) and frees every seat at `at`. Returns the sessions it ended. */
  releaseAllSeats(unit: UnitOfWork, at: Date): Promise<readonly EndedReviewerSession[]>;
  addSession(unit: UnitOfWork, session: NewReviewerSession): Promise<void>;
  findSessionByPassHash(passHash: string): Promise<ReviewerPassRecord | null>;
  /**
   * Moves `last_active_at` to `nowMs` only while the session is open and not past its idle
   * moment. One conditional update, so it and `endSessionIfIdle` never both succeed.
   */
  touchOpenSession(sessionId: number, nowMs: number): Promise<boolean>;
  /**
   * Ends one session idle with a single conditional update: `ended_at` still empty, the idle
   * moment (`last_active_at` plus the idle length) passed at `nowMs`, and the pass not expired
   * first. `ended_at` becomes the idle moment, `end_reason` `idle`. Null when the condition no
   * longer holds (another request, the job or another replica ended it first).
   */
  endSessionIfIdle(
    unit: UnitOfWork,
    sessionId: number,
    nowMs: number,
  ): Promise<EndedReviewerSession | null>;
  /** Ids of open sessions past their idle moment at `nowMs`, oldest activity first. */
  findIdleSessionIds(nowMs: number, limit: number): Promise<number[]>;
  /** Newest first, with the seat candidates at `nowMs`. */
  listSessions(page: number, pageSize: number, nowMs: number): Promise<ReviewerSessionRecordPage>;
}

/** The `reviewer` role and its ephemeral accounts. */
export interface ReviewerAccountGateway {
  /** Returns the role id. */
  bumpRolePolicyVersion(unit: UnitOfWork): Promise<number>;
  /** Bumps `token_version` of one account: its access token dies on the next request. */
  revokeAccountSessions(unit: UnitOfWork, accountId: number): Promise<void>;
  /** Bumps `token_version` of every reviewer account; returns their ids. */
  revokeAllSessions(unit: UnitOfWork): Promise<number[]>;
  createAccount(unit: UnitOfWork, email: string): Promise<CreatedReviewerAccount>;
  /** Reviewer accounts whose every pass has ended or passed 48 h and whose seats are released, by id. */
  findExpiredAccountIds(nowMs: number, limit: number): Promise<number[]>;
  deleteAccounts(ids: readonly number[]): Promise<void>;
}

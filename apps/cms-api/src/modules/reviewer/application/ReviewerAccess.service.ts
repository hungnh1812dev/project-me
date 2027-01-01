import { createHash, createHmac, hkdfSync, randomBytes, randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';

import { UNKNOWN_CLIENT_IP } from '../../../common/constants/Limits.constants';
import { Clock } from '../../../common/time/Clock.service';
import type { PageQuery } from '../../../common/validation/SharedSchemas.rules';
import {
  CORE_TRANSACTION_RUNNER,
  type TransactionRunner,
  type UnitOfWork,
} from '../../../infrastructure/database/TransactionRunner.port';
import {
  AccessPolicyService,
  REVIEWER_ROLE_SLUG,
  REVIEWER_SETTINGS_SUBJECT,
  reviewerActor,
  ROLE_LOOKUP,
  VersionCache,
  type AccountActor,
  type RoleLookup,
} from '../../access';
import { TURNSTILE_VERIFIER, type TurnstileVerifier } from '../../human-check';
import { AccessTokenService, reviewerSessionIdle, USER_AGENT_MAX_LENGTH } from '../../identity';
import {
  AUDIT_ACTIONS,
  AUDIT_AUTH_METHODS,
  auditActorOf,
  auditChangesOf,
  SecurityAuditService,
  selfActor,
} from '../../security-audit';
import {
  REVIEWER_ACCESS_TOKEN_TTL_MS,
  REVIEWER_ACCOUNT,
  REVIEWER_DEVICE_ID_BYTES,
  REVIEWER_IDLE_ENDED_BY,
  REVIEWER_IDLE_TIMEOUT_SECONDS,
  REVIEWER_MAX_SEATS,
  REVIEWER_PASS_BYTES,
  REVIEWER_PASS_TTL_MS,
  REVIEWER_SESSION_ENDED_BY,
  type ReviewerSessionEndedBy,
  type ReviewerVisitorRole,
} from '../domain/Reviewer.constants';
import {
  admitReviewerEntry,
  isReviewerPassIdle,
  isReviewerPassUsable,
  reviewerDisabled,
  reviewerFeatureOff,
  reviewerKeyOf,
  reviewerPassInvalid,
  reviewerUnavailable,
  seatReleaseAtOf,
  seatsHeldAt,
  type CreatedReviewerSession,
  type CreatedReviewerSessionView,
  type ReviewerEntryStatusView,
  type ReviewerSessionPage,
  type ReviewerStatusView,
} from '../domain/ReviewerAdmission.rules';
import {
  IS_REVIEWER_FEATURE_ENABLED,
  REVIEWER_ACCOUNT_GATEWAY,
  REVIEWER_IP_KEY,
  REVIEWER_REPOSITORY,
  type EndedReviewerSession,
  type ReviewerAccountGateway,
  type ReviewerPassRecord,
  type ReviewerRepository,
} from './Reviewer.port';
import { ReviewerIdleService } from './ReviewerIdle.service';

/** What a visitor sends to start a session (the http layer validates it). */
export interface CreateReviewerSessionInput {
  readonly visitorRole: ReviewerVisitorRole;
  /** Sanitised by the request schema; null when the visitor wrote none. */
  readonly note: string | null;
}

export interface ReviewerSettingsInput {
  readonly enabled: boolean;
}

/** Keyed HMAC of the visitor IP (`reviewer_sessions.ip_hmac`), derived from OTP_PEPPER. */
const REVIEWER_IP_HMAC = {
  HKDF_DIGEST: 'sha256',
  HKDF_INFO: 'abyss/reviewer-ip/v1',
  KEY_BYTES: 32,
  HMAC_ALGORITHM: 'sha256',
} as const;

/** Only this hash of the pass value is stored (canonical "Reviewer session"). */
function hashPass(passValue: string): string {
  return createHash('sha256').update(passValue).digest('hex');
}

/** The key behind `REVIEWER_IP_KEY`; undefined without a pepper (reviewer access then answers 503). */
export function deriveReviewerIpKey(pepper: string | undefined): Buffer | undefined {
  if (pepper === undefined) return undefined;
  return Buffer.from(
    hkdfSync(
      REVIEWER_IP_HMAC.HKDF_DIGEST,
      Buffer.from(pepper, 'utf8'),
      Buffer.alloc(0),
      REVIEWER_IP_HMAC.HKDF_INFO,
      REVIEWER_IP_HMAC.KEY_BYTES,
    ),
  );
}

/**
 * Reviewer access (D2). The owner's toggle lives in `app_settings`;
 * switching it off bumps the reviewer role's `policy_version` and every
 * reviewer account's `token_version`, so live sessions get 401 on their next
 * request. A visitor passes Turnstile and gets an ephemeral `reviewer`
 * account, a 48 h pass (its hash is the only thing stored) and a 15-minute
 * access token; the pass renews the token until it ends, is left, or passes
 * 48 h from the entry (RV-3); the cleanup job then deletes the account.
 */
@Injectable()
export class ReviewerAccessService {
  constructor(
    @Inject(REVIEWER_REPOSITORY) private readonly reviewers: ReviewerRepository,
    @Inject(REVIEWER_ACCOUNT_GATEWAY)
    private readonly accounts: ReviewerAccountGateway,
    @Inject(CORE_TRANSACTION_RUNNER)
    private readonly transactions: TransactionRunner,
    /** Read for `isConfigured` only: the check itself runs in `HumanCheckGuard`. */
    @Inject(TURNSTILE_VERIFIER) private readonly turnstile: TurnstileVerifier,
    @Inject(REVIEWER_IP_KEY) private readonly ipKey: Buffer | undefined,
    private readonly clock: Clock,
    private readonly versions: VersionCache,
    private readonly audit: SecurityAuditService,
    private readonly tokens: AccessTokenService,
    @Inject(IS_REVIEWER_FEATURE_ENABLED)
    private readonly isFeatureEnabled: boolean,
    private readonly access: AccessPolicyService,
    @Inject(ROLE_LOOKUP) private readonly roles: RoleLookup,
    private readonly idle: ReviewerIdleService,
  ) {}

  /** Public: is reviewer access switched on, and can an entry succeed now. */
  async status(): Promise<ReviewerEntryStatusView> {
    this.assertFeatureOn();
    const enabled = await this.reviewers.isEnabled();
    return { enabled, isOpen: enabled && this.isEntryConfigured() };
  }

  async updateSettings(
    actor: AccountActor,
    input: ReviewerSettingsInput,
  ): Promise<ReviewerStatusView> {
    this.assertFeatureOn();
    return this.transactions.run(async (unit) => {
      const wasEnabled = await this.reviewers.isEnabled();
      await this.reviewers.saveEnabled(unit, input.enabled, actor.accountId);
      const roleId = await this.accounts.bumpRolePolicyVersion(unit);
      // Off: kill live sessions (tv mismatch -> 401). Idempotent.
      const accountIds = input.enabled ? [] : await this.accounts.revokeAllSessions(unit);
      // Off also frees every seat at once (RV-5), keeping the real end times.
      if (!input.enabled) {
        const ended = await this.reviewers.releaseAllSeats(unit, new Date(this.clock.now()));
        await this.recordEnds(unit, ended, REVIEWER_SESSION_ENDED_BY.SWITCHED_OFF, actor);
      }
      await this.audit.record(unit, {
        actor: auditActorOf(actor),
        action: AUDIT_ACTIONS.REVIEWER_SETTINGS_CHANGED,
        subject: REVIEWER_SETTINGS_SUBJECT,
        metadata: {
          enabled: input.enabled,
          sessionsRevoked: accountIds.length,
        },
        changes: auditChangesOf(
          AUDIT_ACTIONS.REVIEWER_SETTINGS_CHANGED,
          { enabled: wasEnabled },
          { enabled: input.enabled },
        ),
      });
      unit.afterCommit(() => {
        this.versions.invalidateRole(roleId);
        for (const id of accountIds) this.versions.invalidateAccount(id);
      });
      return { enabled: input.enabled };
    });
  }

  /**
   * `livePass` is the pass cookie value of the request, when it has one. A usable
   * pass (same IP and browser) gives back its own reviewer key, so the old
   * session is replaced and keeps its seat; any other value is ignored.
   */
  async createSession(
    input: CreateReviewerSessionInput,
    ip: string | undefined,
    userAgent: string | undefined,
    livePass?: string,
  ): Promise<CreatedReviewerSession> {
    this.assertFeatureOn();
    const ipKey = this.requireAvailable();
    if (!(await this.reviewers.isEnabled())) throw reviewerDisabled();
    const ipHmac = this.hmacOf(ip ?? UNKNOWN_CLIENT_IP, ipKey);
    const uaHmac = this.hmacOf(userAgent ?? '', ipKey);
    const reviewerKey =
      (await this.reviewerKeyOfLivePass(livePass, { ipHmac, uaHmac })) ??
      reviewerKeyOf({
        ipHmac,
        uaHmac,
        deviceId: randomBytes(REVIEWER_DEVICE_ID_BYTES).toString('hex'),
      });

    const now = this.clock.now();
    const passValue = randomBytes(REVIEWER_PASS_BYTES).toString('base64url');
    const created = await this.createAccountAndSession(
      input,
      { ipHmac, uaHmac, reviewerKey, passHash: hashPass(passValue) },
      userAgent,
      now,
    );

    return {
      ...(await this.signToken(created.documentId, created.tokenVersion, created.policyVersion)),
      passValue,
    };
  }

  /**
   * `POST /reviewer/pass/token`: a new 15-minute token while the pass is usable; 401 otherwise.
   * A renewal is not activity (D32): it never moves `last_active_at`. A pass whose session sat
   * idle answers `401 REVIEWER_SESSION_IDLE`; a session still open past its idle moment is ended
   * here first, so the row exists whichever call finds it.
   */
  async renewToken(
    passValue: string | undefined,
    ip: string | undefined,
    userAgent: string | undefined,
  ): Promise<CreatedReviewerSessionView> {
    const { pass, caller } = await this.findPassOfCaller(passValue, ip, userAgent);
    const nowMs = this.clock.now();
    if (isReviewerPassIdle(pass, caller, nowMs)) {
      await this.idle.endIfIdle(pass.id, REVIEWER_IDLE_ENDED_BY.REQUEST);
      throw reviewerSessionIdle();
    }
    if (!isReviewerPassUsable(pass, caller, nowMs)) throw reviewerPassInvalid();
    return this.signToken(pass.accountDocumentId, pass.accountTokenVersion, pass.policyVersion);
  }

  /** `DELETE /reviewer/pass`: ends the session and kills its access token at once; its seat frees after the delay. */
  async leave(
    passValue: string | undefined,
    ip: string | undefined,
    userAgent: string | undefined,
  ): Promise<void> {
    const pass = await this.requireUsablePass(passValue, ip, userAgent);
    await this.transactions.run(async (unit) => {
      const ended = await this.reviewers.endSessions(unit, [pass.id], new Date(this.clock.now()));
      await this.recordEnds(unit, ended, REVIEWER_SESSION_ENDED_BY.LEFT);
      await this.accounts.revokeAccountSessions(unit, pass.accountId);
      unit.afterCommit(() => this.versions.invalidateAccount(pass.accountId));
    });
  }

  /** Owner: newest first. */
  async listSessions(query: PageQuery): Promise<ReviewerSessionPage> {
    this.assertFeatureOn();
    const now = this.clock.now();
    const { total, rows, seatCandidates } = await this.reviewers.listSessions(
      query.page,
      query.pageSize,
      now,
    );
    return {
      data: rows.map((row) => ({
        id: row.accountDocumentId,
        note: row.noteHtml,
        visitorRole: row.visitorRole,
        purposeTags: row.purposeTags,
        notes: row.notes,
        userAgent: row.userAgent,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        endedAt: row.endedAt?.toISOString() ?? null,
        holdsSeat: seatReleaseAtOf(row) > now,
      })),
      meta: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        seatsInUse: seatsHeldAt(seatCandidates, now).length,
        maxSeats: REVIEWER_MAX_SEATS,
      },
    };
  }

  /** 404 REVIEWER_FEATURE_OFF while the deploy switch is off (ADR 0014). */
  assertFeatureOn(): void {
    if (!this.isFeatureEnabled) throw reviewerFeatureOff();
  }

  private isEntryConfigured(): boolean {
    return this.turnstile.isConfigured && this.ipKey !== undefined;
  }

  /** Returns the IP hashing key; refuses when Turnstile or the key is missing. */
  private requireAvailable(): Buffer {
    if (!this.isEntryConfigured() || this.ipKey === undefined) throw reviewerUnavailable();
    return this.ipKey;
  }

  private async createAccountAndSession(
    input: CreateReviewerSessionInput,
    identity: { ipHmac: string; uaHmac: string; reviewerKey: string; passHash: string },
    userAgent: string | undefined,
    now: number,
  ) {
    const expiresAt = new Date(now + REVIEWER_PASS_TTL_MS);
    const { ipHmac, uaHmac, reviewerKey, passHash } = identity;
    return this.transactions.run(async (unit) => {
      // One creation at a time: the seat counts are then exact.
      await this.reviewers.lockSessionCreation(unit);
      // FOR SHARE: a concurrent switch-off waits for this commit and then ends the new session too.
      if (!(await this.reviewers.isEnabledSharedLock(unit))) throw reviewerDisabled();
      const { replacedSessionIds } = admitReviewerEntry({
        sessions: await this.reviewers.findSeatCandidates(now, unit),
        ipHmac,
        reviewerKey,
        nowMs: now,
      });
      if (replacedSessionIds.length > 0) {
        const replacedAt = new Date(now);
        const ended = await this.reviewers.endSessions(unit, replacedSessionIds, replacedAt);
        await this.reviewers.releaseSeats(unit, replacedSessionIds, replacedAt);
        await this.recordEnds(unit, ended, REVIEWER_SESSION_ENDED_BY.REPLACED);
      }
      const account = await this.accounts.createAccount(
        unit,
        `${REVIEWER_ACCOUNT.EMAIL_PREFIX}${randomUUID()}@${REVIEWER_ACCOUNT.EMAIL_DOMAIN}`,
      );
      await this.reviewers.addSession(unit, {
        accountId: account.id,
        visitorRole: input.visitorRole,
        noteHtml: input.note,
        ipHmac,
        uaHmac,
        reviewerKey,
        passHash,
        userAgent: userAgent?.slice(0, USER_AGENT_MAX_LENGTH) ?? null,
        createdAt: new Date(now),
        expiresAt,
      });
      await this.audit.record(unit, {
        actor: selfActor(account.id),
        action: AUDIT_ACTIONS.REVIEWER_SESSION_CREATED,
        targetId: account.documentId,
        authMethod: AUDIT_AUTH_METHODS.REVIEWER_PASS,
      });
      return account;
    });
  }

  /** SA-16: one `reviewer.session_ended` row per ended session; the reviewer is the actor unless the owner ended it. */
  private async recordEnds(
    unit: UnitOfWork,
    ended: readonly EndedReviewerSession[],
    endedBy: ReviewerSessionEndedBy,
    owner?: AccountActor,
  ): Promise<void> {
    for (const session of ended) {
      await this.audit.record(unit, {
        actor: owner === undefined ? selfActor(session.accountId) : auditActorOf(owner),
        action: AUDIT_ACTIONS.REVIEWER_SESSION_ENDED,
        metadata: { reviewerSessionId: session.accountDocumentId, endedBy },
      });
    }
  }

  private async signToken(
    documentId: string,
    tokenVersion: number,
    policyVersion: number,
  ): Promise<CreatedReviewerSessionView> {
    return {
      accessToken: this.tokens.signReviewerSessionToken({
        sub: documentId,
        tv: tokenVersion,
        pv: policyVersion,
      }),
      expiresAt: new Date(this.clock.now() + REVIEWER_ACCESS_TOKEN_TTL_MS).toISOString(),
      readableSubjects: await this.readableSubjects(),
      idleTimeoutSeconds: REVIEWER_IDLE_TIMEOUT_SECONDS,
    };
  }

  /** What the reviewer role may read now (the Owner edits it); empty when the role is missing. */
  private async readableSubjects(): Promise<string[]> {
    const roleId = await this.roles.findIdBySlug(REVIEWER_ROLE_SLUG);
    const role = roleId === null ? null : await this.versions.getRolePolicy(roleId);
    if (role === null) return [];
    // The ids are not read by the subject list; only the role's rows are.
    return this.access.readableSubjectsOf(reviewerActor(0, 0, role));
  }

  /** The reviewer key of a pass that is usable from this IP and browser; the device id comes from the stored session, never from the client. */
  private async reviewerKeyOfLivePass(
    passValue: string | undefined,
    caller: { ipHmac: string; uaHmac: string },
  ): Promise<string | undefined> {
    if (passValue === undefined) return undefined;
    const pass = await this.reviewers.findSessionByPassHash(hashPass(passValue));
    if (pass === null || !isReviewerPassUsable(pass, caller, this.clock.now())) return undefined;
    return pass.reviewerKey ?? undefined;
  }

  /** Feature switch, then toggle, then the pass: every refusal is the same 401 `REVIEWER_PASS_INVALID`. */
  private async requireUsablePass(
    passValue: string | undefined,
    ip: string | undefined,
    userAgent: string | undefined,
  ): Promise<ReviewerPassRecord> {
    const { pass, caller } = await this.findPassOfCaller(passValue, ip, userAgent);
    if (!isReviewerPassUsable(pass, caller, this.clock.now())) throw reviewerPassInvalid();
    return pass;
  }

  /** The pass record, once the feature is on, the toggle is on and the pass exists; whether it is usable is the caller's rule. */
  private async findPassOfCaller(
    passValue: string | undefined,
    ip: string | undefined,
    userAgent: string | undefined,
  ): Promise<{ pass: ReviewerPassRecord; caller: { ipHmac: string; uaHmac: string } }> {
    this.assertFeatureOn();
    if (passValue === undefined || this.ipKey === undefined) throw reviewerPassInvalid();
    const caller = {
      ipHmac: this.hmacOf(ip ?? UNKNOWN_CLIENT_IP, this.ipKey),
      uaHmac: this.hmacOf(userAgent ?? '', this.ipKey),
    };
    const pass = await this.reviewers.findSessionByPassHash(hashPass(passValue));
    if (pass === null) throw reviewerPassInvalid();
    if (!(await this.reviewers.isEnabled())) throw reviewerPassInvalid();
    return { pass, caller };
  }

  private hmacOf(value: string, key: Buffer): string {
    return createHmac(REVIEWER_IP_HMAC.HMAC_ALGORITHM, key).update(value).digest('hex');
  }
}

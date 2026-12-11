import { createHmac, hkdfSync, randomBytes, randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';

import { UNKNOWN_CLIENT_IP } from '../../../common/constants/Limits.constants';
import { Clock } from '../../../common/time/Clock.service';
import type { ClientMeta } from '../../../common/types/ClientMeta.entity';
import type { PageQuery } from '../../../common/validation/SharedSchemas.rules';
import {
  CORE_TRANSACTION_RUNNER,
  type TransactionRunner,
} from '../../../infrastructure/database/TransactionRunner.port';
import { REVIEWER_SETTINGS_SUBJECT, VersionCache, type AccountActor } from '../../access';
import { TURNSTILE_VERIFIER, type TurnstileVerifier } from '../../human-check';
import { AccessTokenService, USER_AGENT_MAX_LENGTH } from '../../identity';
import { AUDIT_ACTIONS, auditActorOf, SecurityAuditService, selfActor } from '../../security-audit';
import {
  REVIEWER_ACCOUNT,
  REVIEWER_DEVICE_ID_BYTES,
  REVIEWER_SEAT_RELEASE_DELAY_MS,
  REVIEWER_SESSION_TTL_MS,
} from '../domain/Reviewer.constants';
import {
  admitReviewerEntry,
  isReviewerSessionActive,
  reviewerDisabled,
  reviewerFeatureOff,
  reviewerKeyOf,
  reviewerUnavailable,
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
  type ReviewerAccountGateway,
  type ReviewerRepository,
} from './Reviewer.port';

/** What a visitor sends to start a session (the http layer validates it). */
export interface CreateReviewerSessionInput {
  /** Sanitised by the request schema. */
  readonly note: string;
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
 * account and a 24 h access token (no refresh token: the JWT `exp` is the
 * session end; the cleanup job then deletes the account).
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
    meta: ClientMeta,
  ): Promise<ReviewerStatusView> {
    this.assertFeatureOn();
    return this.transactions.run(async (unit) => {
      await this.reviewers.saveEnabled(unit, input.enabled, actor.accountId);
      const roleId = await this.accounts.bumpRolePolicyVersion(unit);
      // Off: kill live sessions (tv mismatch -> 401). Idempotent.
      const accountIds = input.enabled ? [] : await this.accounts.revokeAllSessions(unit);
      // Off also frees every seat at once (RV-5): ended long enough ago to be past the release.
      if (!input.enabled) {
        await this.reviewers.endAllSessions(
          unit,
          new Date(this.clock.now() - REVIEWER_SEAT_RELEASE_DELAY_MS - 1),
        );
      }
      await this.audit.record(unit, {
        actor: auditActorOf(actor),
        action: AUDIT_ACTIONS.REVIEWER_SETTINGS_CHANGED,
        subject: REVIEWER_SETTINGS_SUBJECT,
        metadata: {
          enabled: input.enabled,
          sessionsRevoked: accountIds.length,
        },
        ip: meta.ip,
      });
      unit.afterCommit(() => {
        this.versions.invalidateRole(roleId);
        for (const id of accountIds) this.versions.invalidateAccount(id);
      });
      return { enabled: input.enabled };
    });
  }

  async createSession(
    input: CreateReviewerSessionInput,
    ip: string | undefined,
    userAgent: string | undefined,
    /** The device id of a live pass; a fresh one when the visitor has none. */
    deviceId: string = randomBytes(REVIEWER_DEVICE_ID_BYTES).toString('hex'),
  ): Promise<CreatedReviewerSessionView> {
    this.assertFeatureOn();
    const ipKey = this.requireAvailable();
    if (!(await this.reviewers.isEnabled())) throw reviewerDisabled();
    const ipHmac = this.hmacOf(ip ?? UNKNOWN_CLIENT_IP, ipKey);
    const uaHmac = this.hmacOf(userAgent ?? '', ipKey);
    const reviewerKey = reviewerKeyOf({ ipHmac, uaHmac, deviceId });

    const expiresAt = new Date(this.clock.now() + REVIEWER_SESSION_TTL_MS);
    const created = await this.createAccountAndSession(
      input,
      { ipHmac, uaHmac, reviewerKey },
      userAgent,
      expiresAt,
    );

    return {
      accessToken: this.tokens.signReviewerSessionToken({
        sub: created.documentId,
        tv: created.tokenVersion,
        pv: created.policyVersion,
      }),
      expiresAt: expiresAt.toISOString(),
    };
  }

  /** Owner: newest first. */
  async listSessions(query: PageQuery): Promise<ReviewerSessionPage> {
    this.assertFeatureOn();
    const { total, rows } = await this.reviewers.listSessions(query.page, query.pageSize);
    const now = this.clock.now();
    return {
      data: rows.map((row) => ({
        id: row.accountDocumentId,
        visitorRole: row.visitorRole,
        purposeTags: row.purposeTags,
        notes: row.notes,
        noteHtml: row.noteHtml,
        userAgent: row.userAgent,
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
        active: isReviewerSessionActive(row, now),
      })),
      meta: { page: query.page, pageSize: query.pageSize, total },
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
    identity: { ipHmac: string; uaHmac: string; reviewerKey: string },
    userAgent: string | undefined,
    expiresAt: Date,
  ) {
    const now = this.clock.now();
    const { ipHmac, uaHmac, reviewerKey } = identity;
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
        await this.reviewers.endSessions(unit, replacedSessionIds, new Date(now));
      }
      const account = await this.accounts.createAccount(
        unit,
        `${REVIEWER_ACCOUNT.EMAIL_PREFIX}${randomUUID()}@${REVIEWER_ACCOUNT.EMAIL_DOMAIN}`,
      );
      await this.reviewers.addSession(unit, {
        accountId: account.id,
        noteHtml: input.note,
        ipHmac,
        uaHmac,
        reviewerKey,
        userAgent: userAgent?.slice(0, USER_AGENT_MAX_LENGTH) ?? null,
        createdAt: new Date(now),
        expiresAt,
      });
      await this.audit.record(unit, {
        actor: selfActor(account.id),
        action: AUDIT_ACTIONS.REVIEWER_SESSION_CREATED,
        targetId: account.documentId,
        // No raw visitor IP anywhere in the reviewer flow: the keyed HMAC.
        ip: ipHmac,
      });
      return account;
    });
  }

  private hmacOf(value: string, key: Buffer): string {
    return createHmac(REVIEWER_IP_HMAC.HMAC_ALGORITHM, key).update(value).digest('hex');
  }
}

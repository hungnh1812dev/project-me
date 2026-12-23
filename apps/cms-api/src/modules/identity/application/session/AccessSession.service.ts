import { Inject, Injectable } from '@nestjs/common';

import {
  accountActor,
  REVIEWER_ROLE_SLUG,
  reviewerActor,
  VersionCache,
  type AuthenticatedAccount,
} from '../../../access';
import { notSignedIn, reviewerSessionIdle } from '../../domain/Identity.errors';
import { ACCEPTS_REVIEWER_TOKENS, type ReviewerSessionGate } from '../Identity.port';
import type { AccessTokenClaims, SignedReviewerToken } from './AccessToken.service';

/**
 * D9: `tv` and `pv` are compared with the database through VersionCache on
 * every request.
 * - `tv` below the account's token_version (password write, refresh-token
 *   reuse, 2FA reset), or an account that is not active -> 401.
 * - `pv` never rejects: the request is evaluated with the role's current
 *   permissions, so a permission change applies on the next request with
 *   the same token (§12-11). A `pv` above the cached version forces a
 *   re-read of the role.
 */
@Injectable()
export class AccessSessionService {
  private reviewerSessionGate: ReviewerSessionGate | null = null;

  constructor(
    private readonly versions: VersionCache,
    @Inject(ACCEPTS_REVIEWER_TOKENS)
    private readonly acceptsReviewerTokens: boolean,
  ) {}

  /**
   * Called once by the reviewer module at start. Until it is called every reviewer token is
   * refused: a reviewer request is never let through without its session being checked (D32).
   */
  registerReviewerSessionGate(gate: ReviewerSessionGate): void {
    if (this.reviewerSessionGate !== null) {
      throw new Error('The reviewer session gate is already registered');
    }
    this.reviewerSessionGate = gate;
  }

  async authenticate(claims: AccessTokenClaims): Promise<AuthenticatedAccount> {
    const account = await this.resolveAccount(claims);
    if (account.actor.kind === 'reviewer') {
      await this.requireOpenReviewerSession(account.actor.sessionId);
    }
    return account;
  }

  /**
   * Whether a signed reviewer token would still authenticate as a reviewer at `nowMs`: not
   * expired and the account checks of `authenticate` pass. Writes nothing, never throws,
   * and calls no reviewer session gate; it only tells the activity recorder which rows
   * count as valid-token rows.
   */
  async isReviewerTokenCurrent(token: SignedReviewerToken, nowMs: number): Promise<boolean> {
    if (token.expiresAtMs <= nowMs) return false;
    try {
      const account = await this.resolveAccount(token.claims);
      return account.actor.kind === 'reviewer';
    } catch {
      return false;
    }
  }

  /** RV-16: the request counts as activity of an open session; an idle one ends and answers its own 401. */
  private async requireOpenReviewerSession(reviewerSessionId: number): Promise<void> {
    if (this.reviewerSessionGate === null) throw notSignedIn();
    const verdict = await this.reviewerSessionGate.admitRequest(reviewerSessionId);
    if (verdict === 'idle') throw reviewerSessionIdle();
    if (verdict === 'closed') throw notSignedIn();
  }

  private async resolveAccount(claims: AccessTokenClaims): Promise<AuthenticatedAccount> {
    const account = await this.versions.getAccountVersions(claims.sub, claims.tv);
    if (
      account === null ||
      account.tokenVersion !== claims.tv ||
      account.status !== 'active' ||
      account.isDeleted
    ) {
      throw notSignedIn();
    }
    const role = await this.versions.getRolePolicy(account.roleId, claims.pv);
    if (role === null) throw notSignedIn();
    // D2: a reviewer-role account is always the read-only reviewer actor,
    // whatever the role rows say. No session row = no access.
    let actor = accountActor(account.id, role);
    if (role.slug === REVIEWER_ROLE_SLUG) {
      // ADR 0014: while the deploy switch is off a reviewer token is a 401.
      if (!this.acceptsReviewerTokens) throw notSignedIn();
      if (account.reviewerSessionId === null) throw notSignedIn();
      actor = reviewerActor(account.id, account.reviewerSessionId, role);
    }
    return {
      accountId: claims.sub,
      tokenVersion: claims.tv,
      policyVersion: role.policyVersion,
      actor,
    };
  }
}

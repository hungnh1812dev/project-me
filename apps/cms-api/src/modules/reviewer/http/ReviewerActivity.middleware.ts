import { Inject, Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

import { API_PREFIX } from '../../../common/constants/Api.constants';
import { RATE_LIMIT_STORE, type RateLimitStore } from '../../../common/rate-limit/RateLimit.store';
import { Clock } from '../../../common/time/Clock.service';
import { reviewerRouteSubjectOf, type AuthenticatedAccount } from '../../access';
import { AccessSessionService, AccessTokenService, type SignedReviewerToken } from '../../identity';
import { AUDIT_REQUEST_CONTEXT, type AuditRequestContext } from '../../security-audit';
import {
  ReviewerActivityService,
  type ReviewerRef,
  type ReviewerRequestRecord,
} from '../application/ReviewerActivity.service';
import {
  REVIEWER_REFUSED_TOKEN_RECORDING,
  REVIEWER_VALID_ACTIVITY_RECORDING,
} from '../domain/Reviewer.constants';

const UNMATCHED_ROUTE_PATTERN = 'unmatched';
const BEARER_PREFIX = 'Bearer ';
const API_PATH_PREFIX = `/${API_PREFIX}`;

interface RecordingLimit {
  readonly LIMIT_NAME: string;
  readonly MAX_HITS: number;
  readonly WINDOW_MS: number;
}

const validPassReviewers = new WeakMap<object, ReviewerRef>();

/** `ReviewerPass.controller` calls this once a pass is checked, so the request counts as the reviewer's (SA-4). */
export function markValidReviewerPass(req: Request, reviewer: ReviewerRef): void {
  validPassReviewers.set(req, reviewer);
}

function bearerTokenOf(req: Request): string | undefined {
  const header = req.headers.authorization;
  return header?.startsWith(BEARER_PREFIX) === true
    ? header.slice(BEARER_PREFIX.length).trim()
    : undefined;
}

/** The matched pattern without the API prefix, never the raw path or query (SA-4). */
function routePatternOf(req: Request): string {
  const route = req.route as { path?: unknown } | undefined;
  const pattern = route?.path;
  if (typeof pattern !== 'string') return UNMATCHED_ROUTE_PATTERN;
  return pattern.startsWith(API_PATH_PREFIX) ? pattern.slice(API_PATH_PREFIX.length) : pattern;
}

/**
 * On every response `finish`, finds the reviewer of the request (SA-4) and hands one
 * `reviewer.request` record to `ReviewerActivityService`. Other actors and anonymous
 * requests write nothing.
 */
@Injectable()
export class ReviewerActivityMiddleware implements NestMiddleware {
  private readonly logger = new Logger(ReviewerActivityMiddleware.name);

  constructor(
    private readonly tokens: AccessTokenService,
    private readonly sessions: AccessSessionService,
    private readonly activity: ReviewerActivityService,
    @Inject(AUDIT_REQUEST_CONTEXT) private readonly auditContext: AuditRequestContext,
    @Inject(RATE_LIMIT_STORE) private readonly rateLimits: RateLimitStore,
    private readonly clock: Clock,
  ) {}

  use(req: Request, res: Response, next: NextFunction): void {
    // Bound, so the row written after the answer keeps this request's audit context (SA-8).
    const onFinish = this.auditContext.bind(() => {
      // A throw out of an EventEmitter listener is uncaught and would stop the process.
      try {
        this.record(req, res);
      } catch {
        this.logger.warn('Reviewer activity not recorded');
      }
    });
    res.once('finish', onFinish);
    next();
  }

  /**
   * One row per request of a reviewer, under two per-session limits (SA-4):
   * - valid-token rows (the guard's reviewer actor, a signed token the account checks still
   *   accept on a request no guard ran for, and a valid pass): `REVIEWER_VALID_ACTIVITY_RECORDING`;
   * - refused-token rows (a signed token that is expired or revoked; the recorder resolves
   *   its account while it exists): `REVIEWER_REFUSED_TOKEN_RECORDING` and an age limit.
   * A row over its limit is dropped; the answer never changes.
   */
  private record(req: Request, res: Response): void {
    const recordOf = (reviewer: ReviewerRef): ReviewerRequestRecord => ({
      reviewer,
      method: req.method,
      routePattern: routePatternOf(req),
      status: res.statusCode,
      subject: reviewerRouteSubjectOf(req),
    });
    const user = (req as Request & { user?: AuthenticatedAccount }).user;
    if (user !== undefined) {
      const { actor } = user;
      if (actor.kind !== 'reviewer') return;
      void this.recordWithinLimit(
        REVIEWER_VALID_ACTIVITY_RECORDING,
        user.accountId,
        recordOf({ sessionId: user.accountId, accountId: actor.accountId }),
      );
      return;
    }
    const token = bearerTokenOf(req);
    const signed = token === undefined ? undefined : this.tokens.verifySignedReviewerToken(token);
    if (signed !== undefined) {
      void this.recordSignedToken(signed, recordOf({ sessionId: signed.sub, accountId: null }));
      return;
    }
    const passReviewer = validPassReviewers.get(req);
    if (passReviewer !== undefined) {
      void this.recordWithinLimit(
        REVIEWER_VALID_ACTIVITY_RECORDING,
        passReviewer.sessionId,
        recordOf(passReviewer),
      );
    }
  }

  private async recordSignedToken(
    token: SignedReviewerToken,
    record: ReviewerRequestRecord,
  ): Promise<void> {
    try {
      const nowMs = this.clock.now();
      if (await this.sessions.isReviewerTokenCurrent(token, nowMs)) {
        await this.recordWithinLimit(REVIEWER_VALID_ACTIVITY_RECORDING, token.sub, record);
        return;
      }
      if (nowMs > token.expiresAtMs + REVIEWER_REFUSED_TOKEN_RECORDING.MAX_AGE_PAST_EXPIRY_MS) {
        return;
      }
      await this.recordWithinLimit(REVIEWER_REFUSED_TOKEN_RECORDING, token.sub, record);
    } catch {
      this.logger.warn('Reviewer activity not recorded');
    }
  }

  private async recordWithinLimit(
    limit: RecordingLimit,
    sessionId: string,
    record: ReviewerRequestRecord,
  ): Promise<void> {
    try {
      if (!(await this.isUnderLimit(limit, sessionId))) return;
      await this.activity.recordRequest(record);
    } catch {
      this.logger.warn('Reviewer activity not recorded');
    }
  }

  /** A store at capacity refuses the hit; that counts as over the limit (SA-4). */
  private async isUnderLimit(limit: RecordingLimit, sessionId: string): Promise<boolean> {
    const hit = await this.rateLimits.hit(`${limit.LIMIT_NAME}:${sessionId}`, limit.WINDOW_MS);
    return hit.isRefused !== true && hit.count <= limit.MAX_HITS;
  }
}

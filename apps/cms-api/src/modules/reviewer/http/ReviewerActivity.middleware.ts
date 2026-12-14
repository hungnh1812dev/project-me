import { Inject, Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

import { API_PREFIX } from '../../../common/constants/Api.constants';
import { ClientIpResolver, clientMetaOf } from '../../../common/http/ClientIp.resolver';
import { RATE_LIMIT_STORE, type RateLimitStore } from '../../../common/rate-limit/RateLimit.store';
import { Clock } from '../../../common/time/Clock.service';
import { reviewerRouteSubjectOf, type AuthenticatedAccount } from '../../access';
import { AccessTokenService, type SignedReviewerToken } from '../../identity';
import {
  ReviewerActivityService,
  type ReviewerRef,
  type ReviewerRequestRecord,
} from '../application/ReviewerActivity.service';
import { REVIEWER_REFUSED_TOKEN_RECORDING } from '../domain/Reviewer.constants';

const UNMATCHED_ROUTE_PATTERN = 'unmatched';
const BEARER_PREFIX = 'Bearer ';
const API_PATH_PREFIX = `/${API_PREFIX}`;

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
    private readonly activity: ReviewerActivityService,
    private readonly clientIp: ClientIpResolver,
    @Inject(RATE_LIMIT_STORE) private readonly rateLimits: RateLimitStore,
    private readonly clock: Clock,
  ) {}

  use(req: Request, res: Response, next: NextFunction): void {
    res.once('finish', () => {
      // A throw out of an EventEmitter listener is uncaught and would stop the process.
      try {
        this.record(req, res);
      } catch {
        this.logger.warn('Reviewer activity not recorded');
      }
    });
    next();
  }

  /**
   * The guard's reviewer actor; else a signed reviewer token the guard refused (expired or
   * revoked, or on a request no guard ran for; the recorder resolves its account while it exists), under the SA-4 limits; else a
   * valid pass.
   */
  private record(req: Request, res: Response): void {
    const recordOf = (reviewer: ReviewerRef): ReviewerRequestRecord => ({
      reviewer,
      method: req.method,
      routePattern: routePatternOf(req),
      status: res.statusCode,
      subject: reviewerRouteSubjectOf(req),
      clientIp: clientMetaOf(this.clientIp, req).ip,
    });
    const user = (req as Request & { user?: AuthenticatedAccount }).user;
    if (user !== undefined) {
      const { actor } = user;
      if (actor.kind !== 'reviewer') return;
      void this.activity.recordRequest(
        recordOf({ sessionId: user.accountId, accountId: actor.accountId }),
      );
      return;
    }
    const token = bearerTokenOf(req);
    const refused = token === undefined ? undefined : this.tokens.verifySignedReviewerToken(token);
    if (refused !== undefined) {
      void this.recordRefusedToken(refused, recordOf({ sessionId: refused.sub, accountId: null }));
      return;
    }
    const passReviewer = validPassReviewers.get(req);
    if (passReviewer !== undefined) void this.activity.recordRequest(recordOf(passReviewer));
  }

  private async recordRefusedToken(
    token: SignedReviewerToken,
    record: ReviewerRequestRecord,
  ): Promise<void> {
    try {
      if (!this.isWithinRefusedTokenAge(token) || !(await this.isUnderRefusedTokenRate(token.sub)))
        return;
      await this.activity.recordRequest(record);
    } catch {
      this.logger.warn('Reviewer activity not recorded');
    }
  }

  private isWithinRefusedTokenAge(token: SignedReviewerToken): boolean {
    return (
      this.clock.now() <=
      token.expiresAtMs + REVIEWER_REFUSED_TOKEN_RECORDING.MAX_AGE_PAST_EXPIRY_MS
    );
  }

  /** A store at capacity refuses the hit; that counts as over the limit (SA-4). */
  private async isUnderRefusedTokenRate(sessionId: string): Promise<boolean> {
    const hit = await this.rateLimits.hit(
      `${REVIEWER_REFUSED_TOKEN_RECORDING.LIMIT_NAME}:${sessionId}`,
      REVIEWER_REFUSED_TOKEN_RECORDING.WINDOW_MS,
    );
    return hit.isRefused !== true && hit.count <= REVIEWER_REFUSED_TOKEN_RECORDING.MAX_HITS;
  }
}

import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

import { API_PREFIX } from '../../../common/constants/Api.constants';
import { ClientIpResolver, clientMetaOf } from '../../../common/http/ClientIp.resolver';
import { reviewerRouteSubjectOf, type AuthenticatedAccount } from '../../access';
import { AccessTokenService } from '../../identity';
import { ReviewerActivityService, type ReviewerRef } from '../application/ReviewerActivity.service';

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
  constructor(
    private readonly tokens: AccessTokenService,
    private readonly activity: ReviewerActivityService,
    private readonly clientIp: ClientIpResolver,
  ) {}

  use(req: Request, res: Response, next: NextFunction): void {
    res.once('finish', () => {
      const reviewer = this.reviewerOf(req);
      if (reviewer === undefined) return;
      void this.activity.recordRequest({
        reviewer,
        method: req.method,
        routePattern: routePatternOf(req),
        status: res.statusCode,
        subject: reviewerRouteSubjectOf(req),
        clientIp: clientMetaOf(this.clientIp, req).ip,
      });
    });
    next();
  }

  /**
   * The guard's reviewer actor; else a signed reviewer token (expired included, the account
   * is then unknown: `actor_id` null); else a valid pass.
   */
  private reviewerOf(req: Request): ReviewerRef | undefined {
    const user = (req as Request & { user?: AuthenticatedAccount }).user;
    if (user !== undefined) {
      const { actor } = user;
      return actor.kind === 'reviewer'
        ? { sessionId: user.accountId, accountId: actor.accountId }
        : undefined;
    }
    const token = bearerTokenOf(req);
    const signed = token === undefined ? undefined : this.tokens.verifySignedReviewerToken(token);
    return signed === undefined
      ? validPassReviewers.get(req)
      : { sessionId: signed.sub, accountId: null };
  }
}

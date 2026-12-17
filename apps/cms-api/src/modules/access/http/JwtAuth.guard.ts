import { Injectable, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { firstValueFrom, isObservable } from 'rxjs';

import { ThrottleGuard } from '../../../common/guards/Throttle.guard';
import type { RequestWithId } from '../../../common/middleware/RequestId.middleware';
import type { AuthenticatedAccount } from '../domain/ActorContext.entity';
import { ACCESS_RATE_LIMIT_POLICIES } from './AccessHttp.constants';
import { assertReviewerMayRead, markReviewerRouteSubject } from './ReviewerRoute.guard';

/** Passport strategy name of the Bearer access-token strategy (registered by identity). */
export const JWT_STRATEGY_NAME = 'jwt';

export interface AuthenticatedRequest extends RequestWithId {
  user: AuthenticatedAccount;
}

/**
 * Requires a valid Bearer access token; 401 in the unified error shape otherwise.
 * For a reviewer actor it then counts the reviewer's own rate limit and runs
 * the read-only gate (D30, RV-7, RV-8), before any later guard.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard(JWT_STRATEGY_NAME) {
  constructor(
    private readonly reflector: Reflector,
    private readonly throttle: ThrottleGuard,
  ) {
    super();
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    // Before authentication, so a request the token check refuses keeps its subject too.
    markReviewerRouteSubject(this.reflector, context);
    const result = super.canActivate(context);
    const isAuthenticated = await (isObservable(result) ? firstValueFrom(result) : result);
    if (!isAuthenticated) return false;

    const http = context.switchToHttp();
    const req = http.getRequest<Request & { user: AuthenticatedAccount }>();
    const { actor } = req.user;
    if (actor.kind !== 'reviewer') return true;
    // Counted first, so a flood of refused requests is throttled too (memory only, no I/O).
    await this.throttle.enforce(ACCESS_RATE_LIMIT_POLICIES.REVIEWER_ACTOR, http);
    assertReviewerMayRead(this.reflector, context, actor);
    return true;
  }
}

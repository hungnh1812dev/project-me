import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import type { RequestWithId } from '../../../common/middleware/RequestId.middleware';
import type { AuthenticatedAccount } from '../domain/ActorContext.entity';

/** Passport strategy name of the Bearer access-token strategy (registered by identity). */
export const JWT_STRATEGY_NAME = 'jwt';

export interface AuthenticatedRequest extends RequestWithId {
  user: AuthenticatedAccount;
}

/** Requires a valid Bearer access token; 401 in the unified error shape otherwise. */
@Injectable()
export class JwtAuthGuard extends AuthGuard(JWT_STRATEGY_NAME) {}

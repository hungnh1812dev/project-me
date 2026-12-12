import { Injectable } from '@nestjs/common';
import type { Request } from 'express';

import type { ThrottleSubjectResolver } from '../../../common/rate-limit/ThrottleSubject.port';

type RequestWithActor = Request & {
  user?: { actor?: { kind?: unknown; accountId?: unknown } };
};

/** Reads the actor an earlier guard put on the request; accounts and reviewer accounts are counted per account. */
@Injectable()
export class ActorThrottleSubjectResolver implements ThrottleSubjectResolver {
  accountSubjectOf(req: Request): string | undefined {
    const actor = (req as RequestWithActor).user?.actor;
    const isCountedKind = actor?.kind === 'account' || actor?.kind === 'reviewer';
    if (!isCountedKind || typeof actor.accountId !== 'number') {
      return undefined;
    }
    return String(actor.accountId);
  }

  isAnonymousRequest(req: Request): boolean {
    return (req as RequestWithActor).user?.actor?.kind === 'anonymous';
  }
}

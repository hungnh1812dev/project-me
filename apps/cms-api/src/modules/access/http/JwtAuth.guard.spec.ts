import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { ThrottleGuard } from '../../../common/guards/Throttle.guard';
import { JwtAuthGuard } from './JwtAuth.guard';
import { RequirePermission } from './Permission.guard';
import { reviewerRouteSubjectOf } from './ReviewerRoute.guard';

function refusingHandler(): () => void {
  const handler = (): void => undefined;
  RequirePermission({ action: 'read', subject: 'roles' })({}, 'handler', { value: handler });
  return handler;
}

describe('JwtAuthGuard route subject mark (SA-4)', () => {
  it('marks the subject before authentication, so a refused token keeps it', async () => {
    const req = { params: {}, headers: {} };
    const context = {
      getHandler: () => refusingHandler(),
      getClass: () => Object,
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;
    const guard = new JwtAuthGuard(new Reflector(), {} as ThrottleGuard);
    const passportGuard = Object.getPrototypeOf(JwtAuthGuard.prototype) as {
      canActivate: (context: ExecutionContext) => Promise<boolean>;
    };
    jest.spyOn(passportGuard, 'canActivate').mockRejectedValue(new UnauthorizedException());

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(reviewerRouteSubjectOf(req as never)).toBe('roles');
  });
});

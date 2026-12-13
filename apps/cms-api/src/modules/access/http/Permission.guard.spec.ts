import { ForbiddenException, NotFoundException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { AccessPolicyService } from '../application/AccessPolicy.service';
import type { ActorContext } from '../domain/ActorContext.entity';
import { PERMISSION_METADATA_KEY, PermissionGuard } from './Permission.guard';

jest.mock('../application/AccessPolicy.service', () => ({ AccessPolicyService: class {} }));

const HIDDEN_SLUG = 'cv-profile';
const UNKNOWN_SLUG = 'nonexistent-zz';

function buildGuard(): PermissionGuard {
  const access = {
    policy: () =>
      Promise.resolve({
        catalog: { isContentType: (slug: string) => slug === HIDDEN_SLUG },
        evaluator: { can: () => false },
      }),
  } as unknown as AccessPolicyService;
  return new PermissionGuard(new Reflector(), access);
}

function buildContext(kind: ActorContext['kind'], slug: string): ExecutionContext {
  const handler = (): void => undefined;
  Reflect.defineMetadata(
    PERMISSION_METADATA_KEY,
    { action: 'read', subjectParam: 'slug' },
    handler,
  );
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({
      getRequest: () => ({ params: { slug }, user: { actor: { kind } } }),
    }),
  } as unknown as ExecutionContext;
}

describe('PermissionGuard denial of a content type', () => {
  it('answers a reviewer 404, like an unknown slug', async () => {
    const guard = buildGuard();
    await expect(guard.canActivate(buildContext('reviewer', HIDDEN_SLUG))).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(guard.canActivate(buildContext('reviewer', UNKNOWN_SLUG))).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('keeps 403 for other actors', async () => {
    await expect(
      buildGuard().canActivate(buildContext('account', HIDDEN_SLUG)),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

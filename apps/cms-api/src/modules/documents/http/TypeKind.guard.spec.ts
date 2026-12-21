import { NotFoundException, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';

import type { ContentRegistry } from '../../content-engine';
import { DOCUMENT_KINDS } from './DocumentsHttp.constants';
import { TypeKindGuard } from './TypeKind.guard';

const KIND_OF_TYPE: Record<string, string> = { settings: 'single', article: 'collection' };

function guardFor(routeKind: string | undefined): TypeKindGuard {
  const reflector = { get: () => routeKind } as unknown as Reflector;
  const registry = {
    registry: () =>
      Promise.resolve({
        resolve: (slug: string) => ({ definition: { kind: KIND_OF_TYPE[slug] } }),
      }),
  } as unknown as ContentRegistry;
  return new TypeKindGuard(reflector, registry);
}

function contextOf(slug: unknown): ExecutionContext {
  return {
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ params: { slug } }) }),
  } as unknown as ExecutionContext;
}

describe('TypeKindGuard (CE-17)', () => {
  it('passes a type of the route kind', async () => {
    await expect(guardFor(DOCUMENT_KINDS.SINGLE).canActivate(contextOf('settings'))).resolves.toBe(
      true,
    );
    await expect(
      guardFor(DOCUMENT_KINDS.COLLECTION).canActivate(contextOf('article')),
    ).resolves.toBe(true);
  });

  it('answers a type of the other kind with the unknown-type 404', async () => {
    await expect(guardFor(DOCUMENT_KINDS.SINGLE).canActivate(contextOf('article'))).rejects.toEqual(
      new NotFoundException(),
    );
    await expect(
      guardFor(DOCUMENT_KINDS.COLLECTION).canActivate(contextOf('settings')),
    ).rejects.toEqual(new NotFoundException());
  });

  it('refuses a route with no kind or no slug', async () => {
    await expect(guardFor(undefined).canActivate(contextOf('article'))).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      guardFor(DOCUMENT_KINDS.SINGLE).canActivate(contextOf(undefined)),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

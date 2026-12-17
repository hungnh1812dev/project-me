import { BadRequestException, ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { ActorContext } from '../domain/ActorContext.entity';
import { RequirePermission } from './Permission.guard';
import {
  assertReviewerMayRead,
  markReviewerRouteSubject,
  ReviewerReadable,
  reviewerRouteSubjectOf,
  type ReviewerReadableOptions,
} from './ReviewerRoute.guard';

const REVIEWER = { kind: 'reviewer' } as unknown as ActorContext;
const ACCOUNT = { kind: 'account' } as unknown as ActorContext;
const reflector = new Reflector();

/** A handler marked the way the decorator marks a controller method. */
function markedHandler(options?: ReviewerReadableOptions): () => void {
  const handler = (): void => undefined;
  ReviewerReadable(options)({}, 'handler', { value: handler });
  return handler;
}

const handlers = {
  open: markedHandler(),
  openWithFilters: markedHandler({ listKeyPrefixes: ['filter['] }),
  openPost: markedHandler({ methods: ['POST'] }),
  closed: (): void => undefined,
};

function contextOf(
  handler: () => void,
  request: { method?: string; url?: string; query?: Record<string, unknown> },
): ExecutionContext {
  const url = request.url ?? '/x';
  const req = { method: 'GET', originalUrl: url, query: {}, ...request };
  return {
    getHandler: () => handler,
    getClass: () => Object,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

const check =
  (
    handler: () => void,
    request: Parameters<typeof contextOf>[1] = {},
    actor: ActorContext = REVIEWER,
  ) =>
  () =>
    assertReviewerMayRead(reflector, contextOf(handler, request), actor);

function thrownBy(action: () => void): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('assertReviewerMayRead', () => {
  it('lets every other actor through without reading anything', () => {
    expect(check(handlers.closed, { method: 'DELETE' }, ACCOUNT)).not.toThrow();
  });

  it('refuses a handler that is not marked, 403 REVIEWER_READ_ONLY', () => {
    expect(check(handlers.closed)).toThrow(ForbiddenException);
    const error = thrownBy(check(handlers.closed)) as ForbiddenException;
    expect(error.getResponse()).toMatchObject({ errorCode: 'REVIEWER_READ_ONLY' });
  });

  it.each(['GET', 'HEAD'])('allows %s on a marked handler', (method) => {
    expect(check(handlers.open, { method })).not.toThrow();
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])(
    'refuses %s on a read handler',
    (method) => {
      expect(check(handlers.open, { method })).toThrow(ForbiddenException);
    },
  );

  it('allows the methods a handler declares, and only those', () => {
    expect(check(handlers.openPost, { method: 'POST' })).not.toThrow();
    expect(check(handlers.openPost, { method: 'GET' })).toThrow(ForbiddenException);
  });

  describe('query rules', () => {
    const issueOf = (request: Parameters<typeof contextOf>[1], handler = handlers.open) => {
      const error = thrownBy(check(handler, request));
      if (!(error instanceof BadRequestException)) throw new Error('expected a 400');
      return JSON.stringify(error.getResponse());
    };

    it('refuses a query string over 2,048 bytes, naming the query and not echoing it', () => {
      const body = issueOf({ url: `/x?a=${'z'.repeat(2_048)}`, query: { a: 'z' } });
      expect(body).toContain('"query"');
      expect(body).not.toContain('zzzz');
    });

    it('counts bytes, not characters', () => {
      const multibyte = 'é'.repeat(1_100);
      expect(() => issueOf({ url: `/x?a=${multibyte}`, query: { a: multibyte } })).not.toThrow();
      expect(check(handlers.open, { url: `/x?a=${'z'.repeat(2_040)}`, query: {} })).not.toThrow();
    });

    it('refuses a repeated key the route does not declare as a list', () => {
      expect(issueOf({ query: { sort: ['a', 'b'] } })).toContain('"sort"');
    });

    it('allows a repeated key under a declared list prefix only', () => {
      const query = { 'filter[title][in]': ['a', 'b'] };
      expect(check(handlers.openWithFilters, { query })).not.toThrow();
      expect(issueOf({ query }, handlers.open)).toContain('filter[title][in]');
    });

    it('refuses a page size over 50 and allows 50', () => {
      expect(issueOf({ query: { pageSize: '51' } })).toContain('"pageSize"');
      expect(check(handlers.open, { query: { pageSize: '50' } })).not.toThrow();
    });

    it('refuses status=draft, without the value', () => {
      const body = issueOf({ query: { status: 'draft' } });
      expect(body).toContain('"status"');
      expect(body).not.toContain('draft');
    });

    it('allows status=published', () => {
      expect(check(handlers.open, { query: { status: 'published' } })).not.toThrow();
    });

    it('does not read the query of a refused route (403 first)', () => {
      expect(check(handlers.closed, { query: { status: 'draft' } })).toThrow(ForbiddenException);
    });
  });

  it('keeps the decorator options readable for the route walk', () => {
    const options: ReviewerReadableOptions | undefined = reflector.get(
      'abyss:access:reviewer-readable',
      handlers.openPost,
    );
    expect(options?.methods).toEqual(['POST']);
  });
});

describe('reviewer route subject mark (SA-4)', () => {
  function permissionHandler(requirement: Parameters<typeof RequirePermission>[0]): () => void {
    const handler = (): void => undefined;
    RequirePermission(requirement)({}, 'handler', { value: handler });
    return handler;
  }

  function markedSubject(handler: () => void, params: Record<string, unknown> = {}) {
    const context = contextOf(handler, { params } as never);
    markReviewerRouteSubject(reflector, context);
    return reviewerRouteSubjectOf(context.switchToHttp().getRequest());
  }

  it('marks the system subject of the handler', () => {
    expect(markedSubject(permissionHandler({ action: 'read', subject: 'roles' }))).toBe('roles');
  });

  it('marks the :slug parameter of a content route when it is a slug', () => {
    const handler = permissionHandler({ action: 'read', subjectParam: 'slug' });
    expect(markedSubject(handler, { slug: 'blog-post' })).toBe('blog-post');
  });

  it.each([['Not A Slug!'], ['x'.repeat(101)], [42], [undefined]])(
    'marks no subject for a :slug of %p',
    (slug) => {
      const handler = permissionHandler({ action: 'read', subjectParam: 'slug' });
      expect(markedSubject(handler, { slug })).toBeNull();
    },
  );

  it('marks no subject for a handler without a permission, and reads null without a mark', () => {
    expect(markedSubject(handlers.open)).toBeNull();
    expect(reviewerRouteSubjectOf({} as never)).toBeNull();
  });
});

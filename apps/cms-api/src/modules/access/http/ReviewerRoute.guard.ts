import { ForbiddenException, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import { HTTP_METHODS } from '../../../common/constants/Http.constants';
import { invalidRequest } from '../../../common/http/RequestParsing.rules';
import {
  ACCESS_ERROR_CODES,
  REVIEWER_PAGE_SIZE_MAX,
  REVIEWER_QUERY_MAX_BYTES,
  REVIEWER_QUERY_RULES,
  REVIEWER_READ_ONLY_MESSAGE,
  REVIEWER_ROUTE_SUBJECT_PARAM,
} from '../domain/Access.constants';
import type { ActorContext } from '../domain/ActorContext.entity';
import { PERMISSION_METADATA_KEY, type PermissionRequirement } from './Permission.guard';

/** Metadata key of `@ReviewerReadable()` (read by the reviewer gate). */
export const REVIEWER_READABLE_METADATA_KEY = 'abyss:access:reviewer-readable';

const READ_METHODS: readonly string[] = [HTTP_METHODS.GET, HTTP_METHODS.HEAD];

export interface ReviewerReadableOptions {
  /** Methods a reviewer may use on this handler; default `GET` and `HEAD`. */
  readonly methods?: readonly string[];
  /** Query keys starting with one of these may repeat (a list the route declares). */
  readonly listKeyPrefixes?: readonly string[];
  /** True on a handler that reads documents: its successful answers are recorded too (SA-4). */
  readonly isDocumentRead?: boolean;
}

/**
 * Opens a handler to reviewer tokens (D30, RV-7). Deny by default: a handler
 * without it answers a reviewer `403 REVIEWER_READ_ONLY`.
 */
export const ReviewerReadable = (options: ReviewerReadableOptions = {}) =>
  SetMetadata(REVIEWER_READABLE_METADATA_KEY, options);

function readOnlyRefusal(): ForbiddenException {
  return new ForbiddenException({
    errorCode: ACCESS_ERROR_CODES.REVIEWER_READ_ONLY,
    message: REVIEWER_READ_ONLY_MESSAGE,
  });
}

function rawQueryOf(req: Request): string {
  const start = req.originalUrl.indexOf('?');
  return start === -1 ? '' : req.originalUrl.slice(start + 1);
}

function issue(path: string, message: string): never {
  throw invalidRequest([{ path: [path], message }]);
}

/** RV-8: 400 naming the parameter, never its value. */
function assertNormalisedQuery(req: Request, options: ReviewerReadableOptions): void {
  if (Buffer.byteLength(rawQueryOf(req)) > REVIEWER_QUERY_MAX_BYTES) {
    issue(REVIEWER_QUERY_RULES.QUERY_STRING_PATH, REVIEWER_QUERY_RULES.MESSAGES.TOO_LONG);
  }
  const listPrefixes = options.listKeyPrefixes ?? [];
  for (const [key, value] of Object.entries(req.query)) {
    const isList = listPrefixes.some((prefix) => key.startsWith(prefix));
    if (Array.isArray(value) && !isList) issue(key, REVIEWER_QUERY_RULES.MESSAGES.REPEATED);
  }
  const { PAGE_SIZE_KEY, STATUS_KEY, BLOCKED_STATUS, MESSAGES } = REVIEWER_QUERY_RULES;
  const pageSize = req.query[PAGE_SIZE_KEY];
  if (typeof pageSize === 'string' && Number(pageSize) > REVIEWER_PAGE_SIZE_MAX) {
    issue(PAGE_SIZE_KEY, MESSAGES.PAGE_SIZE);
  }
  if (req.query[STATUS_KEY] === BLOCKED_STATUS) issue(STATUS_KEY, MESSAGES.STATUS);
}

/**
 * The one reviewer check (D30, RV-7, RV-8), called by `JwtAuthGuard` right
 * after it builds the actor: nothing else (permission check, request schema,
 * repository) runs before it. Other actors pass untouched.
 * @throws ForbiddenException `REVIEWER_READ_ONLY` for a handler or method a reviewer may not use.
 * @throws BadRequestException for a query string the reviewer rules refuse.
 */
export function assertReviewerMayRead(
  reflector: Reflector,
  context: ExecutionContext,
  actor: ActorContext,
): void {
  if (actor.kind !== 'reviewer') return;
  const options = reflector.get<ReviewerReadableOptions | undefined>(
    REVIEWER_READABLE_METADATA_KEY,
    context.getHandler(),
  );
  if (options === undefined) throw readOnlyRefusal();
  const req = context.switchToHttp().getRequest<Request>();
  if (!(options.methods ?? READ_METHODS).includes(req.method)) throw readOnlyRefusal();
  assertNormalisedQuery(req, options);
}

interface ReviewerRouteFacts {
  readonly subject: string | null;
  readonly isDocumentRead: boolean;
}

const routeFacts = new WeakMap<object, ReviewerRouteFacts>();

function routeSubjectOf(reflector: Reflector, context: ExecutionContext): string | null {
  const requirement = reflector.getAllAndOverride<PermissionRequirement | undefined>(
    PERMISSION_METADATA_KEY,
    [context.getHandler(), context.getClass()],
  );
  if (requirement === undefined) return null;
  if ('subject' in requirement) return requirement.subject;
  const param: unknown = context.switchToHttp().getRequest<Request>().params[
    requirement.subjectParam
  ];
  const { PATTERN, MAX_LENGTH } = REVIEWER_ROUTE_SUBJECT_PARAM;
  return typeof param === 'string' && param.length <= MAX_LENGTH && PATTERN.test(param)
    ? param
    : null;
}

/**
 * Marks a request with the subject its handler reads and whether it reads documents (SA-4). `JwtAuthGuard` sets it for
 * every request it handles, before authentication, so a request refused with 401 keeps
 * it; only the reviewer recorder reads it.
 */
export function markReviewerRoute(reflector: Reflector, context: ExecutionContext): void {
  const options = reflector.get<ReviewerReadableOptions | undefined>(
    REVIEWER_READABLE_METADATA_KEY,
    context.getHandler(),
  );
  routeFacts.set(context.switchToHttp().getRequest<Request>(), {
    subject: routeSubjectOf(reflector, context),
    isDocumentRead: options?.isDocumentRead === true,
  });
}

/** The subject `JwtAuthGuard` marked on the request; null when none (or the guard never ran). */
export function reviewerRouteSubjectOf(req: Request): string | null {
  return routeFacts.get(req)?.subject ?? null;
}

/** True when the matched handler reads documents; false when the guard never ran. */
export function isReviewerDocumentRead(req: Request): boolean {
  return routeFacts.get(req)?.isDocumentRead ?? false;
}

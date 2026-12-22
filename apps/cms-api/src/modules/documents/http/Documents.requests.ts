import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

import { ERROR_CODES } from '../../../common/constants/Error.constants';
import { invalidRequest, parseRequest } from '../../../common/http/RequestParsing.rules';
import { PAGINATION, queryInt } from '../../../common/validation/SharedSchemas.rules';
import { CONTENT_STATUSES, INT4_MAX } from '../../content-engine';
import {
  DEFAULT_DOCUMENT_STATUS,
  DOCUMENT_ERROR_MESSAGES,
  DOCUMENT_QUERY_LIMITS,
  FILTER_JOINS,
  FILTER_OPERATORS,
  LIST_QUERY_MESSAGES,
  PRESENCE_STATES,
  type FilterJoin,
  type FilterOperator,
  type PresenceState,
} from '../domain/Documents.constants';
import {
  normalizeListQuery,
  type FilterClause,
  type ListDocumentsQuery,
  type SortKey,
} from '../domain/ListQuery.rules';
import {
  DOCUMENT_QUERY_KEYS,
  EXPECTED_VERSION_BODY_KEY,
  FILTER_DEFAULT_OPERATOR,
  FILTER_KEY_PATTERN,
  FILTER_KEY_PREFIX,
  JOIN_KEY_PATTERN,
  JOIN_KEY_PREFIX,
  SORT_DESCENDING_PREFIX,
  SORT_SEPARATOR,
  VERSION_BODY_KEY,
  WHERE_KEY_PATTERN,
  WHERE_KEY_PREFIX,
} from './DocumentsHttp.constants';

type ContentStatus = (typeof CONTENT_STATUSES)[number];

const paramsSchema = z.strictObject({
  [DOCUMENT_QUERY_KEYS.STATUS]: z
    .enum(CONTENT_STATUSES)
    .optional()
    .transform((value): ContentStatus => value ?? DEFAULT_DOCUMENT_STATUS),
  [DOCUMENT_QUERY_KEYS.PAGE]: queryInt(
    PAGINATION.FIRST_PAGE,
    Number.MAX_SAFE_INTEGER,
    PAGINATION.FIRST_PAGE,
  ),
  [DOCUMENT_QUERY_KEYS.PAGE_SIZE]: queryInt(
    1,
    Number.MAX_SAFE_INTEGER,
    PAGINATION.DEFAULT_PAGE_SIZE,
  ),
  [DOCUMENT_QUERY_KEYS.SORT]: z.string().max(DOCUMENT_QUERY_LIMITS.MAX_SORT_LENGTH).optional(),
});

const detailQuerySchema = z.strictObject({
  [DOCUMENT_QUERY_KEYS.STATUS]: z
    .enum(CONTENT_STATUSES)
    .optional()
    .transform((value): ContentStatus => value ?? DEFAULT_DOCUMENT_STATUS),
});

/** The query of a single document read: `status` only; any other key is a 400. */
export function parseStatusQuery(query: unknown): { status: ContentStatus } {
  return parseRequest(detailQuerySchema, query);
}

const isOperator = (op: string): op is FilterOperator =>
  (FILTER_OPERATORS as readonly string[]).includes(op);

function badFilter(message: string, part: string = DOCUMENT_QUERY_KEYS.FILTER): never {
  throw invalidRequest([{ path: [part], message }]);
}

const isJoin = (value: unknown): value is FilterJoin =>
  (FILTER_JOINS as readonly unknown[]).includes(value);

function parseSort(raw: string | undefined): SortKey[] {
  if (raw === undefined) return [];
  return raw.split(SORT_SEPARATOR).map((part): SortKey => {
    const descending = part.startsWith(SORT_DESCENDING_PREFIX);
    const path = descending ? part.slice(SORT_DESCENDING_PREFIX.length) : part;
    return { path, direction: descending ? 'desc' : 'asc' };
  });
}

function conditionOf(
  path: string | undefined,
  rawOp: string | undefined,
  raw: unknown,
  part: string,
): Omit<FilterClause, 'join'> {
  const op = rawOp ?? FILTER_DEFAULT_OPERATOR;
  if (path === undefined) return badFilter(LIST_QUERY_MESSAGES.FILTER_BAD_PATH, part);
  if (!isOperator(op)) return badFilter('Unknown filter operator.', part);
  const values = Array.isArray(raw) ? raw : [raw];
  if (!values.every((value): value is string => typeof value === 'string')) {
    return badFilter(LIST_QUERY_MESSAGES.FILTER_BAD_VALUE, part);
  }
  return { path, op, values };
}

function parseFilter(key: string, raw: unknown): FilterClause {
  const match = FILTER_KEY_PATTERN.exec(key);
  return { ...conditionOf(match?.[1], match?.[2], raw, DOCUMENT_QUERY_KEYS.FILTER), join: 'and' };
}

/**
 * The `where[<i>]...` and `join[<i>]` keys as clauses ordered by `<i>`.
 * The indexes are 0..n-1 with one condition each; `join[0]` and a join with
 * no condition are refused; a missing join is `and`.
 */
function parseWhere(entries: [string, unknown][]): FilterClause[] {
  const part = DOCUMENT_QUERY_KEYS.WHERE;
  const conditions = new Map<number, Omit<FilterClause, 'join'>>();
  const joins = new Map<number, FilterJoin>();
  for (const [key, raw] of entries) {
    const whereMatch = WHERE_KEY_PATTERN.exec(key);
    const joinMatch = JOIN_KEY_PATTERN.exec(key);
    const index = Number(whereMatch?.[1] ?? joinMatch?.[1]);
    if (whereMatch === null && joinMatch === null)
      return badFilter(LIST_QUERY_MESSAGES.WHERE_BAD_KEY, part);
    if (whereMatch !== null) {
      if (conditions.has(index)) return badFilter(LIST_QUERY_MESSAGES.WHERE_BAD_KEY, part);
      conditions.set(index, conditionOf(whereMatch[2], whereMatch[3], raw, part));
    } else {
      if (index === 0 || !isJoin(raw))
        return badFilter(LIST_QUERY_MESSAGES.WHERE_JOIN_INVALID, part);
      joins.set(index, raw);
    }
  }
  const isOutsideSequence = (index: number) => !conditions.has(index) || index >= conditions.size;
  if ([...conditions.keys(), ...joins.keys()].some(isOutsideSequence)) {
    return badFilter(LIST_QUERY_MESSAGES.WHERE_INDEX_GAP, part);
  }
  return [...conditions.entries()]
    .sort(([a], [b]) => a - b)
    .map(([index, condition]) => ({ ...condition, join: joins.get(index) ?? 'and' }));
}

/**
 * Parses the query string of `GET /documents/:slug`. Express 5 hands over a
 * flat map (`filter[title][contains]` is one key), so filters are matched by
 * key. Anything unknown or malformed is a 400 that names the parameter kind,
 * never the submitted value.
 */
export function parseListQuery(query: unknown): ListDocumentsQuery {
  const entries = typeof query === 'object' && query !== null ? Object.entries(query) : [];
  const isConditionKey = (key: string) =>
    key.startsWith(FILTER_KEY_PREFIX) ||
    key.startsWith(WHERE_KEY_PREFIX) ||
    key.startsWith(JOIN_KEY_PREFIX);
  const filterEntries = entries.filter(([key]) => key.startsWith(FILTER_KEY_PREFIX));
  const whereEntries = entries.filter(
    ([key]) => key.startsWith(WHERE_KEY_PREFIX) || key.startsWith(JOIN_KEY_PREFIX),
  );
  if (filterEntries.length > 0 && whereEntries.length > 0) {
    return badFilter(LIST_QUERY_MESSAGES.WHERE_WITH_FILTER, DOCUMENT_QUERY_KEYS.WHERE);
  }
  const rest = Object.fromEntries(entries.filter(([key]) => !isConditionKey(key)));
  const params = parseRequest(paramsSchema, rest);
  return normalizeListQuery({
    status: params.status,
    page: params.page,
    pageSize: params.pageSize,
    sort: parseSort(params.sort),
    filters:
      whereEntries.length > 0
        ? parseWhere(whereEntries)
        : filterEntries.map(([key, value]) => parseFilter(key, value)),
  });
}

const versionSchema = z.int().min(1).max(INT4_MAX);

const updateVersionSchema = z.object({ [VERSION_BODY_KEY]: versionSchema });

function asObject(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new BadRequestException({
      errorCode: ERROR_CODES.BAD_REQUEST,
      message: DOCUMENT_ERROR_MESSAGES.INVALID_BODY,
    });
  }
  return body as Record<string, unknown>;
}

/** `POST` body: the document tree (`{ values?, components? }`); its keys are checked by the write allowlist. */
export function parseCreateBody(body: unknown): Record<string, unknown> {
  return asObject(body);
}

/**
 * `PUT` body: the tree plus the `version` the client edited. `version` is
 * taken out here, so it can never reach the field allowlist or the SQL.
 */
export function parseUpdateBody(body: unknown): {
  version: number;
  tree: Record<string, unknown>;
} {
  const tree = Object.fromEntries(
    Object.entries(asObject(body)).filter(([key]) => key !== VERSION_BODY_KEY),
  );
  const parsed = parseRequest(updateVersionSchema, body);
  return { version: parsed[VERSION_BODY_KEY], tree };
}

const publishBodySchema = z.strictObject({
  [EXPECTED_VERSION_BODY_KEY]: versionSchema,
});

/** `POST .../publish` body: only the draft version being published. */
export function parsePublishBody(body: unknown): number {
  return parseRequest(publishBodySchema, body)[EXPECTED_VERSION_BODY_KEY];
}

const presenceBodySchema = z.strictObject({
  state: z.enum(PRESENCE_STATES).default('editing'),
});

/** `POST .../presence` body: `{ state? }`, nothing else (default `editing`). */
export function parsePresenceBody(body: unknown): PresenceState {
  return parseRequest(presenceBodySchema, body ?? {}).state;
}

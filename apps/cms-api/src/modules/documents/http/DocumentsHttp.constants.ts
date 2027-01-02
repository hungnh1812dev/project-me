import {
  ONE_MINUTE_MS,
  RATE_LIMIT_KEY_SOURCES,
  type RateLimitRule,
} from '../../../common/constants/Limits.constants';
import type { ContentTypeKind } from '../../content-engine';
import { LIST_QUERY_PARTS } from '../domain/Documents.constants';

/** The kind segment of a document route (CE-13, D36); each kind has its own controller. */
export const DOCUMENT_KINDS = {
  SINGLE: 'single',
  COLLECTION: 'collection',
} as const satisfies Record<string, ContentTypeKind>;

/** Route param holding a record's document_id in DOCUMENTS_ROUTES. */
export const DOCUMENT_ID_PARAM = 'documentId';

/** Query parameters of `GET /documents/collection/:slug` (everything else is a 400). */
export const DOCUMENT_QUERY_KEYS = {
  STATUS: 'status',
  ...LIST_QUERY_PARTS,
} as const;

/** `filter[field]=v` (same as `eq`) and `filter[field][op]=v`. */
export const FILTER_KEY_PREFIX = 'filter[';
export const FILTER_KEY_PATTERN = /^filter\[([^[\]]{1,200})\](?:\[([^[\]]{1,16})\])?$/;
export const FILTER_DEFAULT_OPERATOR = 'eq';

/**
 * Ordered conditions: `where[<i>][field][op]=v` (repeat the key for a range or
 * `in`) and `join[<i>]=and|or` (from index 1: how condition i joins the one before).
 */
export const WHERE_KEY_PREFIX = 'where[';
export const WHERE_KEY_PATTERN = /^where\[(\d{1,3})\]\[([^[\]]{1,200})\](?:\[([^[\]]{1,16})\])?$/;
export const JOIN_KEY_PREFIX = 'join[';
export const JOIN_KEY_PATTERN = /^join\[(\d{1,3})\]$/;

/** Sort direction prefix: `sort=-updatedAt,title`. */
export const SORT_DESCENDING_PREFIX = '-';
export const SORT_SEPARATOR = ',';
/** Body key of `PUT` carrying the version the client edited. */
export const VERSION_BODY_KEY = 'version';

/** Body key of `POST .../publish`: the draft version the client reviewed. */
export const EXPECTED_VERSION_BODY_KEY = 'expectedVersion';

/** Body keys of `POST /documents/collection/:slug/bulk/*`. */
export const BULK_BODY_KEYS = {
  ATOMIC: 'atomic',
  ITEMS: 'items',
  DOCUMENT_ID: 'documentId',
} as const;

/** SPEC §9 documents. `:documentId` is the record's document_id. */
export const DOCUMENTS_ROUTES = {
  ROOT: 'documents',
  /** Controller paths of the kind routes (CE-10..CE-12); each kind controller sits under its own root. */
  SINGLE_ROOT: `documents/${DOCUMENT_KINDS.SINGLE}`,
  COLLECTION_ROOT: `documents/${DOCUMENT_KINDS.COLLECTION}`,
  SLUG: ':slug',
  SLUG_DOCUMENT: ':slug/:documentId',
  /** Single type writes: the type's one document, no id in the path (CE-15). */
  SINGLE_PUBLISH: ':slug/publish',
  SINGLE_UNPUBLISH: ':slug/unpublish',
  SINGLE_DISCARD: ':slug/discard',
  SINGLE_PRESENCE: ':slug/presence',
  PUBLISH: ':slug/:documentId/publish',
  UNPUBLISH: ':slug/:documentId/unpublish',
  DISCARD: ':slug/:documentId/discard',
  PRESENCE: ':slug/:documentId/presence',
  /** SPEC §9 bulk: the controller lives under `documents/collection/:slug/bulk`, registered before the collection controller (`bulk` is no document id). */
  BULK_PREFIX: ':slug/bulk',
  BULK_CREATE: 'create',
  BULK_PUBLISH: 'publish',
  BULK_UNPUBLISH: 'unpublish',
  BULK_DELETE: 'delete',
} as const;

export const DOCUMENTS_RATE_LIMIT_POLICIES = {
  /**
   * Anonymous `GET /documents/{single,collection}/...` (user decision): 120 per minute per
   * IP. Signed-in accounts and API tokens are not counted. In memory.
   */
  DOCUMENT_READ_ANONYMOUS: [
    {
      name: 'document-read:anonymous-ip',
      keySource: RATE_LIMIT_KEY_SOURCES.ANONYMOUS_IP,
      maxHits: 120,
      windowMs: ONE_MINUTE_MS,
    },
  ],
  DOCUMENT_STATS: [
    {
      name: 'document-stats:actor',
      keySource: RATE_LIMIT_KEY_SOURCES.ACTOR,
      maxHits: 30,
      windowMs: ONE_MINUTE_MS,
    },
  ],
} as const satisfies Record<string, readonly RateLimitRule[]>;

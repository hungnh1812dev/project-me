import type { ConditionValueKind, RecordSystemField } from '../../access';

/** Error codes of the documents API. */
export const DOCUMENT_ERROR_CODES = {
  NOT_FOUND: 'DOCUMENT_NOT_FOUND',
  /** A write names a `version` that is no longer the stored one (SPEC §9). */
  VERSION_CONFLICT: 'DOCUMENT_VERSION_CONFLICT',
  /** A write value fails the field's type or `required` rule. */
  INVALID: 'DOCUMENT_INVALID',
  /** Publish or unpublish on a content type without draft and publish. */
  NOT_PUBLISHABLE: 'DOCUMENT_NOT_PUBLISHABLE',
  /** Discard on a document whose draft already equals the published copy, or that has none. */
  NOT_MODIFIED: 'DOCUMENT_NOT_MODIFIED',
  /** Create on a single type that already has a document (CE-15). */
  SINGLE_EXISTS: 'DOCUMENT_SINGLE_EXISTS',
  /** A bulk request on a single type (SPEC §9: bulk is for collections). */
  BULK_NOT_COLLECTION: 'DOCUMENT_BULK_NOT_COLLECTION',
  /** A bulk request over the item, component row or body limits. */
  BULK_LIMIT: 'DOCUMENT_BULK_LIMIT',
  /** A list of a link-only type for an actor with no write action (CM-13). */
  LIST_NOT_ALLOWED: 'DOCUMENT_LIST_NOT_ALLOWED',
} as const;

/** Limits of one document write, single or one item of a bulk create. */
export const DOCUMENT_WRITE_LIMITS = {
  MAX_COMPONENT_ROWS: 200,
  /** Holds a `richtext` at its cap when every character takes four bytes. */
  MAX_BODY_BYTES: 1024 * 1024,
} as const;

export const DOCUMENT_ERROR_MESSAGES = {
  NOT_FOUND: 'Document not found.',
  VERSION_CONFLICT:
    'The document was changed by someone else. Review the current version and submit again.',
  INVALID_BODY: 'The request body is not valid.',
  NOT_PUBLISHABLE: 'This content type has no draft and publish.',
  NOT_MODIFIED: 'The draft has no changes to discard.',
  PUBLISH_CONFLICT: 'The draft was changed since you loaded it. Reload it and publish again.',
  REQUIRED: 'is required',
  TOO_MANY_COMPONENT_ROWS: `hold more than ${DOCUMENT_WRITE_LIMITS.MAX_COMPONENT_ROWS} items in all`,
  INVALID_TYPE: 'does not match the type of the field',
  LIST_NOT_ALLOWED: 'This content type cannot be listed.',
  SINGLE_EXISTS: 'This single type already has its document.',
  DRAFTS_FORBIDDEN: 'You may not read drafts of this content type.',
  BULK_NOT_COLLECTION: 'Bulk requests are only available for collections.',
  BULK_DUPLICATE_DOCUMENT: 'The same document appears twice in the request.',
  UNSUPPORTED_FIELD:
    'The field cannot be used in a filter or sort: only top-level scalar fields and system fields can.',
  UNSUPPORTED_OPERATOR: 'The operator cannot be used with this field.',
  INVALID_VALUE: 'The value does not match the type of the field.',
  LIST_ONLY_KEY_REFUSED: 'This key cannot be used in this list.',
} as const;

/** `status` default when a request names none: what the public sees. */
export const DEFAULT_DOCUMENT_STATUS = 'published';

export const FILTER_OPERATORS = [
  'eq',
  'ne',
  'in',
  'gt',
  'gte',
  'lt',
  'lte',
  'contains',
  'ncontains',
  'between',
  'nbetween',
] as const;
export type FilterOperator = (typeof FILTER_OPERATORS)[number];

/** Operators that take exactly two values: the bounds of a range, both included. */
export const RANGE_OPERATORS: readonly FilterOperator[] = ['between', 'nbetween'];

const EQUALITY: readonly FilterOperator[] = ['eq', 'ne', 'in'];
const ORDERING: readonly FilterOperator[] = [...EQUALITY, 'gt', 'gte', 'lt', 'lte'];
const RANGEABLE: readonly FilterOperator[] = [...ORDERING, ...RANGE_OPERATORS];

/**
 * Operators the GraphQL filter inputs offer per kind (the schema does not
 * grow with the REST operators). `contains` is a case-insensitive substring match.
 */
export const GRAPHQL_OPERATORS_BY_KIND: Readonly<
  Record<ConditionValueKind, readonly FilterOperator[]>
> = {
  string: [...EQUALITY, 'contains'],
  integer: ORDERING,
  decimal: ORDERING,
  date: ORDERING,
  datetime: ORDERING,
  boolean: EQUALITY,
  uuid: EQUALITY,
};

/**
 * Operators a value kind supports on the REST list: the GraphQL set plus
 * `ncontains` (string) and the range operators `between` / `nbetween`
 * (integer, decimal, date, datetime).
 */
export const OPERATORS_BY_KIND: Readonly<Record<ConditionValueKind, readonly FilterOperator[]>> = {
  ...GRAPHQL_OPERATORS_BY_KIND,
  string: [...GRAPHQL_OPERATORS_BY_KIND.string, 'ncontains'],
  integer: RANGEABLE,
  decimal: RANGEABLE,
  date: RANGEABLE,
  datetime: RANGEABLE,
};

/** How a condition joins the one before it; the first condition's join is not used. */
export const FILTER_JOINS = ['and', 'or'] as const;
export type FilterJoin = (typeof FILTER_JOINS)[number];

export const SORT_DEFAULT: readonly { path: string; direction: 'desc' }[] = [
  { path: 'updatedAt', direction: 'desc' },
];

/** The parts of a list query a refusal can name; REST maps its URL keys to these. */
export const LIST_QUERY_PARTS = {
  PAGE: 'page',
  PAGE_SIZE: 'pageSize',
  SORT: 'sort',
  FILTER: 'filter',
  WHERE: 'where',
} as const;

/** Why a list query was refused; shared by REST and GraphQL. */
export const LIST_QUERY_MESSAGES = {
  FILTER_TOO_MANY: 'Too many filter entries.',
  FILTER_BAD_PATH: 'Malformed filter parameter.',
  FILTER_BAD_VALUE: 'Invalid filter value.',
  WHERE_BAD_KEY: 'Malformed where or join parameter.',
  WHERE_INDEX_GAP: 'The where conditions must be numbered 0, 1, 2 without a gap.',
  WHERE_JOIN_INVALID: 'A join is and or or, and the first condition has none.',
  WHERE_WITH_FILTER: 'Use filter or where, not both.',
  SORT_BAD_KEY: 'Invalid sort key.',
  SORT_DUPLICATE_OR_TOO_MANY: 'Too many or repeated sort keys.',
  PAGE_OUT_OF_RANGE: 'page is out of range.',
  PAGE_SIZE_OUT_OF_RANGE: 'pageSize is out of range.',
} as const;

export const DOCUMENT_QUERY_LIMITS = {
  MAX_FILTERS: 10,
  MAX_SORT_KEYS: 3,
  MAX_IN_VALUES: 20,
  MAX_VALUE_LENGTH: 255,
  MAX_SORT_LENGTH: 500,
  /** Deepest page reachable: with the largest page size, one million rows. */
  MAX_PAGE: 10_000,
} as const;

/** What each root system field compares as. */
export const SYSTEM_FIELD_KINDS: Readonly<Record<RecordSystemField, ConditionValueKind>> = {
  documentId: 'uuid',
  version: 'integer',
  publishedAt: 'datetime',
  locale: 'string',
  createdAt: 'datetime',
  updatedAt: 'datetime',
  createdBy: 'integer',
  updatedBy: 'integer',
};

/** Name of the placeholder uid of a submitted component item that has none yet. */
export const NEW_ITEM_UID = '';

/**
 * SPEC D16 presence: a heartbeat keeps an editor listed for this long (canonical-values "Presence").
 * Stays above the cms-admin heartbeat interval so two missed beats do not drop an editor.
 */
export const PRESENCE_TTL_MS = 150_000;

/** Most live presence entries held in memory; at the cap new editors are refused (429). */
export const PRESENCE_MAX_ENTRIES = 5_000;

export const PRESENCE_STATES = ['viewing', 'editing'] as const;
export type PresenceState = (typeof PRESENCE_STATES)[number];

export const PRESENCE_MESSAGES = {
  STORE_FULL: 'Too many active editors, try again later.',
} as const;

/** SPEC §6 bulk limits. */
export const BULK_LIMITS = {
  MAX_ITEMS: 50,
  MAX_COMPONENT_ROWS_PER_ITEM: DOCUMENT_WRITE_LIMITS.MAX_COMPONENT_ROWS,
  MAX_BODY_BYTES: 1024 * 1024,
} as const;

export const BULK_MESSAGES = {
  TOO_MANY_ITEMS: `A bulk request holds at most ${BULK_LIMITS.MAX_ITEMS} items.`,
  TOO_MANY_COMPONENT_ROWS: `An item holds at most ${BULK_LIMITS.MAX_COMPONENT_ROWS_PER_ITEM} component rows.`,
  BODY_TOO_LARGE: `The request body is larger than ${BULK_LIMITS.MAX_BODY_BYTES} bytes.`,
  INVALID_JSON: 'The request body is not valid JSON.',
} as const;

export interface BulkRequest<Item> {
  atomic: boolean;
  items: Item[];
}

export interface PublishItem {
  documentId: string;
  expectedVersion: number;
}

/** Per-item outcome in a bulk response. */
export const BULK_ITEM_STATUS = { OK: 'ok', ERROR: 'error' } as const;

/** The bulk operations, one route each. */
export const BULK_OPERATIONS = ['create', 'publish', 'unpublish', 'delete'] as const;
export type BulkOperation = (typeof BULK_OPERATIONS)[number];

/** SPEC §16.2: derived from the two row versions, never stored. */
export const PUBLISH_STATES = ['draft', 'modified', 'published'] as const;
export type PublishState = (typeof PUBLISH_STATES)[number];

/**
 * Keys only the REST document list and read know (CE-19, CE-20): never stored,
 * never in GraphQL. `kind` is what they compare and sort as; `choices` (in
 * lifecycle order) are the filter values of a key whose sort value is the
 * choice's position.
 */
export const LIST_ONLY_KEYS = {
  id: { kind: 'integer' },
  publishState: { kind: 'integer', choices: PUBLISH_STATES },
} as const satisfies Record<string, { kind: ConditionValueKind; choices?: readonly string[] }>;
export type ListOnlyKey = keyof typeof LIST_ONLY_KEYS;

export function isListOnlyKey(path: string): path is ListOnlyKey {
  return Object.hasOwn(LIST_ONLY_KEYS, path);
}

/** Operators a key with `choices` supports. */
export const CHOICE_OPERATORS: readonly FilterOperator[] = ['eq', 'ne', 'in'];

import type { NavSectionId } from '@config/NavSections.constants';

import type { FieldWidth } from '../content-types';

/** Form-state key holding a component item's `componentUid` ('' = new item). */
export const ITEM_UID_KEY = '__uid';

/** A non-repeatable component holds at most this many items. */
export const SINGLE_COMPONENT_MAX_ITEMS = 1;

/** Document `status` query values (SPEC §9). */
export const DOCUMENT_STATUS = {
  DRAFT: 'draft',
  PUBLISHED: 'published',
} as const;

/** Which row of a document a caller reads: its draft, or the published one. */
export type DocumentReadMode = (typeof DOCUMENT_STATUS)[keyof typeof DOCUMENT_STATUS];

/** `publishState` values cms-api derives for draft readers (SPEC §16.2). */
export const PUBLISH_STATE = {
  DRAFT: 'draft',
  MODIFIED: 'modified',
  PUBLISHED: 'published',
} as const;

export type PublishState = (typeof PUBLISH_STATE)[keyof typeof PUBLISH_STATE];

/** Body key carrying the draft version a publish or discard was based on. */
export const EXPECTED_VERSION_KEY = 'expectedVersion';

/** Route segment that stands for "no document yet". */
export const NEW_DOCUMENT_SEGMENT = 'new';

/** Field `type` values of cms-api's content definitions. */
export const FIELD_TYPE = {
  STRING: 'string',
  TEXT: 'text',
  RICHTEXT: 'richtext',
  INTEGER: 'integer',
  DECIMAL: 'decimal',
  BIGINTEGER: 'biginteger',
  FLOAT: 'float',
  DOUBLE: 'double',
  TIME: 'time',
  ENUMERATION: 'enumeration',
  BOOLEAN: 'boolean',
  DATE: 'date',
  DATETIME: 'datetime',
  JSON: 'json',
  MEDIA: 'media',
  METADATA: 'metadata',
  COMPONENT: 'component',
} as const;

/** Caps of a content value (D28 point 2); a copy of cms-api's public constants, kept equal by a contract test. */
export const VALUE_CAPS = {
  textMaxLength: 1_000,
  stringMaxLength: 20_000,
  richtextMaxLength: 200_000,
  jsonMaxBytes: 65_536,
  jsonMaxDepth: 20,
} as const;

/** Caps of the page metadata texts (CM-18); a copy of cms-api's public constants, kept equal by a contract test. */
export const PAGE_METADATA_LIMITS = {
  titleMaxLength: 70,
  descriptionMaxLength: 160,
  imageAltMaxLength: 160,
  addressMaxLength: 2048,
  keywordsMaxEntries: 20,
  keywordMaxLength: 100,
  imagesMaxEntries: 4,
} as const;

/** The cards `twitter.card` takes (CM-18); a copy of cms-api's public constants. */
export const PAGE_METADATA_TWITTER_CARDS = ['summary', 'summary_large_image'] as const;

/** The dotted keys a `metadata` value may hold (CM-18 "Keys"); a copy of cms-api's public constants. */
export const PAGE_METADATA_KEY_PATHS = [
  'title',
  'description',
  'keywords',
  'openGraph.title',
  'openGraph.description',
  'openGraph.images',
  'twitter.card',
  'twitter.title',
  'twitter.description',
  'twitter.images',
  'alternates.canonical',
] as const;

/** A path on this site (CM-18 "Addresses"); a copy of cms-api's `sitePathPattern`. */
export const SITE_PATH_PATTERN = /^\/(?!\/)[^\\\s#]*$/;

/** Grid columns per field level; `FIELD_COLUMN_SPAN` maps a field width onto them. */
export const FIELD_COLUMN_SPAN: Readonly<Record<FieldWidth, string>> = {
  '1/3': 'sm:col-span-2',
  '1/2': 'sm:col-span-3',
  full: 'sm:col-span-6',
};

/** Placeholder cms-api sends for a value the caller's role cannot read. */
export const MASKED_VALUE = '***';

/** Joins an item's title and subtitle values in its header (CE-7). */
export const ITEM_SUBTITLE_SEPARATOR = ' - ';

/** Response key listing the paths the caller's role cannot read. */
export const MASKED_FIELDS_KEY = '_maskedFields';

/** Presence heartbeat period (SPEC D16); the server drops an entry after 150 s (canonical-values "Presence"). */
export const PRESENCE_HEARTBEAT_MS = 60_000;

/** `state` values the presence endpoint accepts. */
export const PRESENCE_STATE = {
  VIEWING: 'viewing',
  EDITING: 'editing',
} as const;

/** Rows per page of the collection list; stays under the bulk item limit. */
export const CONTENT_LIST_PAGE_SIZE = 10;

/** The most rows per page a reviewer's list read may ask for (the API's reviewer cap). */
export const CONTENT_REVIEWER_PAGE_SIZE_MAX = 50;

/** The list's first page and sort order; a request leaves out a key that holds its default (CE-14). */
export const LIST_DEFAULT_PAGE = 1;
export const LIST_DEFAULT_SORT = '-updatedAt';

/** How long a content type's schema read is kept before asking again (canonical "Admin content type schema cache", ADM-14). */
export const CONTENT_TYPE_SCHEMA_CACHE_MS = 5 * 60 * 1000;

/** Items per bulk request (cms-api `DOCUMENT_BULK_LIMIT`). */
export const BULK_MAX_ITEMS = 50;

/** Value columns shown beside the title column of the collection list. */
export const LIST_MAX_VALUE_COLUMNS = 3;

/** Bulk endpoints (`POST /documents/collection/:slug/bulk/<action>`). */
export const BULK_ACTION = {
  CREATE: 'create',
  PUBLISH: 'publish',
  UNPUBLISH: 'unpublish',
  DELETE: 'delete',
} as const;

export type BulkAction = (typeof BULK_ACTION)[keyof typeof BULK_ACTION];

/** Per-item result `status` of a bulk response. */
export const BULK_ITEM_STATUS = { OK: 'ok', ERROR: 'error' } as const;

/** System sort key of the list (cms-api default order is `-updatedAt`). */
export const LIST_UPDATED_KEY = 'updatedAt';
/** Key of the list's Status column (a sort and filter key of the draft list, CE-20). */
export const LIST_PUBLISH_STATE_KEY = 'publishState';
/** Key of the list's ID column: the number of the document's draft row (CE-19). */
export const LIST_ID_KEY = 'id';
/** Key of the list's last column, the row actions menu (CE-22); never a sort or filter key. */
export const LIST_ACTIONS_KEY = 'row-actions';

/** Wait after the last key before a typed filter value is applied (canonical-values "Admin list tables"). */
export const LIST_FILTER_DEBOUNCE_MS = 300;
/** Most filter rows one list request carries (cms-api `MAX_FILTERS`). */
export const MAX_LIST_FILTERS = 10;
/** Longest filter value cms-api accepts. */
export const LIST_FILTER_VALUE_MAX_LENGTH = 255;

/** How a filter row joins the row before it; AND binds before OR. */
export type ListJoin = 'and' | 'or';

/** The cms-api filter operators the list filter sends. */
export type ListFilterOperator =
  'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'ncontains' | 'between' | 'nbetween';

/** What the filter value of a column is, which decides its methods. */
export type ListFilterKind = 'text' | 'number' | 'date' | 'datetime' | 'choice';

/** One way to compare a column: `copyKey` names its label in the list copy. */
export interface ListFilterMethod {
  id: string;
  copyKey: string;
  operator: ListFilterOperator;
  /** How many values the API operator takes (a range takes two). */
  valueCount: number;
}

const method = (id: string, operator: ListFilterOperator, valueCount = 1): ListFilterMethod => ({
  id,
  copyKey: id,
  operator,
  valueCount,
});

const EQUALITY_METHODS = [method('is', 'eq'), method('isNot', 'ne')];

const ORDERED_NUMBER_METHODS = [
  method('equals', 'eq'),
  method('notEquals', 'ne'),
  method('greaterThan', 'gt'),
  method('greaterOrEqual', 'gte'),
  method('lessThan', 'lt'),
  method('lessOrEqual', 'lte'),
];

const dayMethods = (onOperators: { on: ListFilterOperator; notOn: ListFilterOperator }) => {
  const dayCount = onOperators.on === 'between' ? 2 : 1;
  return [
    method('on', onOperators.on, dayCount),
    method('notOn', onOperators.notOn, dayCount),
    method('before', 'lt'),
    method('after', 'gt'),
    method('onOrBefore', 'lte'),
    method('onOrAfter', 'gte'),
    method('between', 'between', 2),
  ];
};

/** Methods of each filter kind (CE-21); a new method or kind is one entry here. */
export const LIST_FILTER_METHODS: Readonly<Record<ListFilterKind, readonly ListFilterMethod[]>> = {
  text: [method('contains', 'contains'), method('notContains', 'ncontains'), ...EQUALITY_METHODS],
  number: ORDERED_NUMBER_METHODS,
  // A date column holds a day, so "on" is equality; a date-time holds moments, so "on" is the day's range.
  date: dayMethods({ on: 'eq', notOn: 'ne' }),
  datetime: dayMethods({ on: 'between', notOn: 'nbetween' }),
  choice: EQUALITY_METHODS,
};

/** `kind` of a content type that holds many documents (bulk works on these). */
export const COLLECTION_KIND = 'collection';

/** `kind` of a content type that holds exactly one document. */
export const SINGLE_KIND = 'single';

/** Side-menu section of each content-type `kind`; a new kind is one entry here. */
export const NAV_SECTION_BY_KIND: Readonly<Record<string, NavSectionId>> = {
  [SINGLE_KIND]: 'singleTypes',
  [COLLECTION_KIND]: 'collectionTypes',
};

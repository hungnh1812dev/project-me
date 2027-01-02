/** Postgres schema that holds every generated content table (SPEC §8.2). */
export const CONTENT_DB_SCHEMA = 'content';

/** SPEC §6: max component nesting below the root. */
export const MAX_COMPONENT_DEPTH = 3;

/** Most fields of one content type or one component. */
export const MAX_FIELDS_PER_LIST = 200;

/** Nesting past which input is refused before the recursive schema parse (stack safety, not a product rule). */
export const PARSE_SAFE_NESTING_LIMIT = 100;

/** SPEC §6: Postgres NAMEDATALEN - 1. Longer names are silently truncated by Postgres. */
export const MAX_IDENTIFIER_BYTES = 63;

/** SPEC §6: canonical rule every generated SQL identifier must match. */
export const SQL_IDENTIFIER_PATTERN = /^[a-z][a-z0-9_]*$/;

/** Content type slug as written in the definition (kebab-case, used in URLs). */
/** `0001_<label>.sql`: zero-padded sequence keeps lexical order = apply order. */
export const MIGRATION_SEQUENCE_DIGITS = 4;

export const SLUG_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/** Longest slug a route accepts; keeps the folder name under the file-system name limit. */
export const SLUG_MAX_LENGTH = 100;

/**
 * Slugs no content type may take: `schema-save` names a route under `/content-types` (SB-16);
 * `single` and `collection` name the kind segment of the document routes (CE-13, D36).
 */
export const RESERVED_CONTENT_TYPE_SLUGS: ReadonlySet<string> = new Set([
  'schema-save',
  'single',
  'collection',
]);

/** Joins the slug and component values into a component table name. */
export const TABLE_PATH_SEPARATOR = '__';

/** Max length of a content type `displayName`, counted in Unicode code points. */
export const DISPLAY_NAME_MAX_LENGTH = 60;

/** Widths a non-component field may take in the admin form grid (ADR 0019 decision 8). */
export const FIELD_WIDTHS = ['1/3', '1/2', 'full'] as const;

/** Width the content types API reports for a field that sets none. */
export const DEFAULT_FIELD_WIDTH = 'full' satisfies (typeof FIELD_WIDTHS)[number];

export const CONTENT_TYPE_KINDS = ['single', 'collection'] as const;

export const SCALAR_FIELD_TYPES = [
  'string',
  'text',
  'richtext',
  'integer',
  'biginteger',
  'float',
  'double',
  'decimal',
  'boolean',
  'date',
  'datetime',
  'time',
  'enumeration',
  'json',
  'media',
  'metadata',
] as const;

/** Caps of the page metadata values, in Unicode code points after trimming (canonical-values "Page metadata"). */
export const PAGE_METADATA_LIMITS = {
  titleMaxLength: 70,
  descriptionMaxLength: 160,
  imageAltMaxLength: 160,
  addressMaxLength: 2048,
  keywordsMaxEntries: 20,
  keywordMaxLength: 100,
  imagesMaxEntries: 4,
} as const;

/** Values of `twitter.card` a `metadata` field accepts (CM-18). */
export const PAGE_METADATA_TWITTER_CARDS = ['summary', 'summary_large_image'] as const;

/** The allowed keys of a `metadata` value, dotted (CM-18 "Keys"); held equal to the schema by a spec. */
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

/** A path on the site: one leading `/`, not `//`, no `\`, whitespace or `#` (CM-18). */
export const SITE_PATH_PATTERN = /^\/(?!\/)[^\\\s#]*$/;

/** Entries an `enumeration` field may list in `options`. */
export const MAX_ENUM_OPTIONS = 50;

/** Max length of one `options` entry, counted in Unicode code points. */
export const MAX_ENUM_OPTION_LENGTH = 100;

export const COMPONENT_FIELD_TYPE = 'component';

/** Stored as an int referencing `public.file_library(id)`. */
export const MEDIA_FIELD_TYPE = 'media' satisfies (typeof SCALAR_FIELD_TYPES)[number];

/** File kinds a `media` field may accept; the media module's kinds come from this list. */
export const MEDIA_FIELD_KINDS = ['image', 'pdf', 'video', 'audio'] as const;
export type MediaFieldKind = (typeof MEDIA_FIELD_KINDS)[number];

/** Holds sanitized HTML whose `img[data-media-id]` elements reference media files. */
export const RICHTEXT_FIELD_TYPE = 'richtext' satisfies (typeof SCALAR_FIELD_TYPES)[number];

export const FIELD_TYPES = [...SCALAR_FIELD_TYPES, COMPONENT_FIELD_TYPE] as const;

/** Engine-owned columns of every root table (SPEC §8.1 / §8.2). */
export const ROOT_SYSTEM_COLUMNS = [
  'id',
  'document_id',
  'version',
  'published_at',
  'locale',
  'created_at',
  'updated_at',
  'created_by',
  'updated_by',
] as const;

/** Engine-owned columns of every component table (SPEC §8.2). */
export const COMPONENT_SYSTEM_COLUMNS = [
  'id',
  'component_uid',
  'parent_id',
  'order_index',
] as const;

/**
 * Names the engine or API owns even without a column today (`status` is the
 * draft/published filter). Fields may not use them anywhere.
 */
export const ENGINE_RESERVED_NAMES = [
  ...new Set<string>([...ROOT_SYSTEM_COLUMNS, ...COMPONENT_SYSTEM_COLUMNS, 'status']),
];

/** Suffixes appended to a table name for the objects the SQL generator names explicitly. */
export const RELATION_NAME_SUFFIXES = {
  primaryKey: '_pk',
  parentForeignKey: '_parent_fk',
  parentOrderIndex: '_parent_idx',
  draftUnique: '_draft_uq',
  publishedUnique: '_published_uq',
  publishedListIndex: '_published_idx',
  draftUpdatedIndex: '_draft_upd_idx',
  publishedUpdatedIndex: '_pub_upd_idx',
  mediaForeignKey: '_media_fk',
} as const;

/** Rule codes carried by every definition validation error. */
export const DEFINITION_RULES = {
  /** Shape is wrong: unknown key, wrong type, missing property. */
  SCHEMA_INVALID: 'schema.invalid',
  /** A name fails the slug pattern or its SQL form fails `^[a-z][a-z0-9_]*$`. */
  IDENTIFIER_INVALID: 'identifier.invalid',
  /** A name is an engine-owned column or a Postgres reserved word. */
  IDENTIFIER_RESERVED: 'identifier.reserved',
  /** A composed SQL name is longer than 63 bytes. */
  IDENTIFIER_TOO_LONG: 'identifier.too_long',
  /** Two names are equal after normalisation. */
  IDENTIFIER_COLLISION: 'identifier.collision',
  /** A component is nested deeper than MAX_COMPONENT_DEPTH. */
  COMPONENT_DEPTH_EXCEEDED: 'component.depth_exceeded',
  /** A `displayName`, on the content type or on a field, is empty, untrimmed, holds a control character or is too long. */
  DISPLAY_NAME_INVALID: 'display_name.invalid',
} as const;

/**
 * Engine bookkeeping tables. They live in the `content` schema with a
 * leading underscore, which no slug can produce, so they never collide with
 * generated tables, and Prisma (which owns `public`) never sees them.
 */
export const META_TABLES = {
  migrations: '_migrations',
  contentTypes: '_content_types',
} as const;

/** Definition hashing is domain logic (`SqlGenerator.rules`), so these two stay out of the adapters constants. */
export const SNAPSHOT_FORMAT_VERSION = 1;
export const HASH_ALGORITHM = 'sha256';

/** What a destructive change does to data (SB-18 step 4); `drop-kept` removes a column or table CM-16 kept. */
export const DESTRUCTIVE_CHANGE_KINDS = {
  DROP_COLUMN: 'drop-column',
  DROP_TABLE: 'drop-table',
  CHANGE_TYPE: 'change-type',
  DROP_KEPT: 'drop-kept',
} as const;
export type DestructiveChangeKind =
  (typeof DESTRUCTIVE_CHANGE_KINDS)[keyof typeof DESTRUCTIVE_CHANGE_KINDS];

/** How the owner resolves a destructive save: drop the data (`apply`) or keep it in the database (`schema-only`). */
export const DESTRUCTIVE_SAVE_ACTIONS = {
  APPLY: 'apply',
  SCHEMA_ONLY: 'schema-only',
} as const;
export type DestructiveSaveAction =
  (typeof DESTRUCTIVE_SAVE_ACTIONS)[keyof typeof DESTRUCTIVE_SAVE_ACTIONS];

/** `<table>.<column>` or `<table>`: the target of a destructive change, a data step declaration and a kept entry. */
export const CHANGE_TARGET_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)?$/;

/**
 * Which row of a document an operation targets (SPEC D11). The root tables
 * have no status column: a draft row has `published_at IS NULL`, the
 * published row has it set.
 */
export const CONTENT_STATUSES = ['draft', 'published'] as const;

/** Codes carried by content engine runtime errors (registry and repository). */
export const CONTENT_ERROR_CODES = {
  /** The slug is not in the registry. */
  CONTENT_TYPE_UNKNOWN: 'content_type.unknown',
  /** No root row for this document id + status. */
  DOCUMENT_NOT_FOUND: 'document.not_found',
  /** The tree input is malformed (wrong type, unknown key, too many items). */
  TREE_INVALID: 'tree.invalid',
  /** A `componentUid` or `documentId` is not a UUID. */
  TREE_INVALID_UID: 'tree.invalid_uid',
  /** The same `componentUid` appears twice in one list. */
  TREE_DUPLICATE_UID: 'tree.duplicate_uid',
  /** A `componentUid` sent to replaceTree does not exist under that parent and field. */
  TREE_UNKNOWN_UID: 'tree.unknown_uid',
} as const;

/** A non-repeatable component holds at most this many items. */
export const SINGLE_COMPONENT_MAX_ITEMS = 1;

/** Longest stored richtext URL: a link `href` or an external image `src` (RT-4, D38). */
export const RICHTEXT_URL_MAX_LENGTH = 2048;

/** Longest `alt` kept on an external richtext image; the media alt cap (media `ALT_MAX_LENGTH`) by value, as content-engine does not import media. */
export const RICHTEXT_IMAGE_ALT_MAX_LENGTH = 500;

/** RT-6: most images a stored gallery keeps; the rest are dropped. */
export const RICHTEXT_GALLERY_MAX_IMAGES = 20;

/** URL schemes a stored richtext link may use; the admin editor offers the same list. */
export const RICHTEXT_ALLOWED_URL_SCHEMES = ['http', 'https', 'mailto', 'tel'] as const;

/**
 * Text colours the richtext editor offers and the sanitizer keeps (ADR 0020 §9).
 * `hex: null` clears the colour. Every hex has at least 4.5:1 contrast on white;
 * stored lower case as `style="color: #rrggbb"` on `span`.
 */
export const RICHTEXT_TEXT_COLORS = [
  { name: 'default', hex: null },
  { name: 'gray', hex: '#475569' },
  { name: 'red', hex: '#b91c1c' },
  { name: 'orange', hex: '#c2410c' },
  { name: 'amber', hex: '#b45309' },
  { name: 'green', hex: '#15803d' },
  { name: 'teal', hex: '#0f766e' },
  { name: 'blue', hex: '#1d4ed8' },
  { name: 'violet', hex: '#6d28d9' },
  { name: 'pink', hex: '#be185d' },
] as const;

/** `text-align` values kept on paragraphs and headings. */
export const RICHTEXT_TEXT_ALIGNMENTS = ['left', 'center', 'right', 'justify'] as const;

/**
 * Postgres reserved key words (both "reserved" and "reserved (can be function
 * or type)" in the SQL Key Words appendix, PG 16). Neither kind can be used
 * unquoted as a table or column name.
 * Generated SQL quotes identifiers anyway; banning them keeps hand-written
 * SQL and tooling safe.
 */
export const SQL_RESERVED_WORDS = [
  'all',
  'analyse',
  'analyze',
  'and',
  'any',
  'array',
  'as',
  'asc',
  'asymmetric',
  'authorization',
  'binary',
  'both',
  'case',
  'cast',
  'check',
  'collate',
  'collation',
  'column',
  'concurrently',
  'constraint',
  'create',
  'cross',
  'current_catalog',
  'current_date',
  'current_role',
  'current_schema',
  'current_time',
  'current_timestamp',
  'current_user',
  'default',
  'deferrable',
  'desc',
  'distinct',
  'do',
  'else',
  'end',
  'except',
  'false',
  'fetch',
  'for',
  'foreign',
  'freeze',
  'from',
  'full',
  'grant',
  'group',
  'having',
  'ilike',
  'in',
  'initially',
  'inner',
  'intersect',
  'into',
  'is',
  'isnull',
  'join',
  'lateral',
  'leading',
  'left',
  'like',
  'limit',
  'localtime',
  'localtimestamp',
  'natural',
  'not',
  'notnull',
  'null',
  'offset',
  'on',
  'only',
  'or',
  'order',
  'outer',
  'overlaps',
  'placing',
  'primary',
  'references',
  'returning',
  'right',
  'select',
  'session_user',
  'similar',
  'some',
  'symmetric',
  'system_user',
  'table',
  'tablesample',
  'then',
  'to',
  'trailing',
  'true',
  'union',
  'unique',
  'user',
  'using',
  'variadic',
  'verbose',
  'when',
  'where',
  'window',
  'with',
] as const;

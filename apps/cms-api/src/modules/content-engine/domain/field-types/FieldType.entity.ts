/** What a value is compared as in a permission condition or a list filter. */
export type FieldValueKind =
  'string' | 'integer' | 'decimal' | 'boolean' | 'date' | 'datetime' | 'uuid';

/** Name of the GraphQL output type of a field; the graphql module maps it to the type object. */
export type GraphqlOutputName =
  | 'String'
  | 'Int'
  | 'Float'
  | 'BigInt'
  | 'Decimal'
  | 'Boolean'
  | 'Date'
  | 'DateTime'
  | 'Time'
  | 'Json'
  | 'Media';

/**
 * Everything the content modules decide per scalar field type. Adding a type
 * means adding one entry to `FIELD_TYPE_SPECS`; every property is required so
 * a missing answer is a compile error, never a silent default.
 */
/** Request-scoped facts a type may need to check a value (additive; types that do not need it ignore it). */
export interface CoerceFieldKeys {
  readonly unsigned?: boolean | undefined;
  readonly options?: readonly string[] | undefined;
}

export interface CoerceContext {
  /** Origins a richtext `img` src may point to (the active media storage's delivery origin). */
  readonly richtextImageOrigins?: readonly string[] | undefined;
  /** The field being written: its `unsigned` and `options` keys. */
  readonly field?: CoerceFieldKeys | undefined;
}

export interface FieldTypeSpec {
  /** Postgres column type. */
  readonly columnType: string;
  /** Comparison kind in permission conditions; `null` = not usable in a condition. */
  readonly conditionKind: FieldValueKind | null;
  /**
   * May a client filter or sort a list on this field. Separate from
   * `conditionKind` on purpose: `media` compares as an integer in
   * conditions, but its column holds the internal file id, which a client
   * must never be able to probe.
   */
  readonly listQueryable: boolean;
  /** Value an unreadable field takes in a response (SPEC §6 mask). */
  readonly maskedValue: 'sentinel' | 'null';
  /** The column holds a `file_library.id` that must be embedded on read and protected from deletion. */
  readonly referencesMedia: boolean;
  /** An editor types or picks a value for the type, so a field of it may carry a `default` (CM-11). */
  readonly acceptsDefault: boolean;
  /** The type has a one-line text form, so a repeatable component may name a field of it as the item title or subtitle (CM-14). */
  readonly canTitleItem: boolean;
  /**
   * A page-level type stands only at the top level of a content type, once
   * per type, without `required`, `sensitive` or `default` (CM-18). Absent = false.
   */
  readonly isPageLevel?: boolean;
  readonly graphqlOutput: GraphqlOutputName;
  /**
   * The cap an API value breaks, as the end of a sentence about the field, or `undefined`
   * (D28 point 2). Asked before `coerceValue`, so an over-cap value is never sanitized or
   * serialized. `null` = `coerceValue` already bounds every value of the type.
   */
  readonly findCapIssue: ((value: unknown) => string | undefined) | null;
  /**
   * Checks an API body value and returns the value to store (datetimes
   * normalized, richtext sanitized); `undefined` = the value does not fit
   * the type. Never throws, never returns the input unchecked for a type
   * that has a rule.
   */
  readonly coerceValue: (value: unknown, context?: CoerceContext) => unknown;
  /** API value -> column value, for types the driver cannot send as they are. */
  readonly encodeForColumn?: (value: unknown) => unknown;
}

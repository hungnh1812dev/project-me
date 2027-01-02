import { sql, type Expression, type RawBuilder, type SqlBool } from 'kysely';

import {
  RECORD_SYSTEM_COLUMNS,
  RECORD_SYSTEM_FIELDS,
  type ConditionValueKind,
  type RecordSystemField,
} from '../../access';
import { CONTENT_DB_SCHEMA, type RegisteredContentType } from '../../content-engine';
import { filterRefused, typedFilterValues, type FilterValue } from '../domain/DocumentFilter.rules';
import {
  CHOICE_OPERATORS,
  DOCUMENT_ERROR_MESSAGES,
  isListOnlyKey,
  LIST_ONLY_KEYS,
  SYSTEM_FIELD_KINDS,
  type ListOnlyKey,
} from '../domain/Documents.constants';
import { queryKindOfField, type FilterClause, type SortKey } from '../domain/ListQuery.rules';

/** Characters `contains` must escape so the value matches literally. */
const LIKE_SPECIALS_PATTERN = /[\\%_]/g;

/** What a list query filters or sorts on: a root column or a derived SQL expression. */
export interface QueryColumn {
  expression: RawBuilder<unknown>;
  kind: ConditionValueKind;
  /** Accepted filter values, in the order of the sort value they stand for (`publishState`). */
  choices?: readonly string[];
}

const COUNTERPART_VERSION_ALIAS = 'counterpart_version';
const DRAFT_ID_ALIAS = 'draft_id';

/** Where the repository finds the two derived values on a selected row. */
export const DERIVED_COLUMN_ALIASES = {
  counterpartVersion: COUNTERPART_VERSION_ALIAS,
  draftId: DRAFT_ID_ALIAS,
} as const;

/** A column of the row a list or read query is about. */
function outerColumn(table: string, column: string) {
  return sql.ref(`${table}.${column}`);
}

/**
 * A value read from the document's other copy (draft for published and the
 * reverse), as a correlated subquery over the same table. Each branch of the
 * case fixes `published_at` to a constant, so it matches one of the partial
 * unique indexes on `document_id` instead of scanning the table per row.
 */
function counterpartValue<T>(table: string, selected: RawBuilder<unknown>): RawBuilder<T | null> {
  const other = sql.id(CONTENT_DB_SCHEMA, table);
  const documentId = outerColumn(table, 'document_id');
  return sql<T | null>`(case when ${outerColumn(table, 'published_at')} is null
    then (select ${selected} from ${other} o where o.document_id = ${documentId} and o.published_at is not null limit 1)
    else (select ${selected} from ${other} o where o.document_id = ${documentId} and o.published_at is null limit 1) end)`;
}

/**
 * Correlated subquery: the version of the document's other copy (the draft
 * row for a published row and the reverse). Only the version is read, with
 * no row condition applied to that other row.
 */
export function counterpartVersionSql(table: string): RawBuilder<number | null> {
  return counterpartValue<number>(table, sql`o.version`);
}

/**
 * The id of the document's draft row (CE-19): the row's own id on a draft
 * row, a lookup of the draft by `document_id` on a published row. A published
 * row with no draft cannot occur; it reads as its own id.
 */
export function draftIdSql(table: string): RawBuilder<number> {
  const own = outerColumn(table, 'id');
  return sql<number>`(case when ${outerColumn(table, 'published_at')} is null then ${own}
    else coalesce(${counterpartValue<number>(table, sql`o.id`)}, ${own}) end)`;
}

/**
 * The position of the row in the lifecycle, draft 0, modified 1, published 2
 * (SPEC §16.2): the other copy's version against the row's own, read in one
 * subquery; no other copy reads as draft for a draft row and published for a
 * published row.
 */
export function publishStateSql(table: string): RawBuilder<number> {
  const version = outerColumn(table, 'version');
  const draftState = LIST_ONLY_KEYS.publishState.choices.indexOf('draft');
  const publishedState = LIST_ONLY_KEYS.publishState.choices.indexOf('published');
  const modifiedState = LIST_ONLY_KEYS.publishState.choices.indexOf('modified');
  const otherState = counterpartValue<number>(
    table,
    sql`case when o.version = ${version} then ${sql.lit(publishedState)} else ${sql.lit(modifiedState)} end`,
  );
  return sql<number>`coalesce(${otherState},
    case when ${outerColumn(table, 'published_at')} is null then ${sql.lit(draftState)} else ${sql.lit(publishedState)} end)`;
}

/** The SQL of each list-only key; a new key is one entry here and one in `LIST_ONLY_KEYS`. */
const LIST_ONLY_EXPRESSIONS: Readonly<Record<ListOnlyKey, (table: string) => RawBuilder<unknown>>> =
  {
    id: draftIdSql,
    publishState: publishStateSql,
  };

const SYSTEM_FIELDS: ReadonlySet<string> = new Set(RECORD_SYSTEM_FIELDS);

/**
 * The column of a root system field or top-level scalar field. Components,
 * nested paths, `json` fields (no equality or order) and `media` fields (the
 * stored internal id is private) are not queryable.
 * Call after `QueryGuard.assert`, which already checked the path exists and
 * is readable.
 * @throws DomainError (invalid_input) when the path cannot be filtered or sorted.
 */
export function queryColumnOf(type: RegisteredContentType, path: string): QueryColumn {
  if (isListOnlyKey(path)) {
    const key = LIST_ONLY_KEYS[path];
    const expression = LIST_ONLY_EXPRESSIONS[path](type.root.plan.name);
    return 'choices' in key
      ? { expression, kind: key.kind, choices: key.choices }
      : { expression, kind: key.kind };
  }
  if (SYSTEM_FIELDS.has(path)) {
    const field = path as RecordSystemField;
    return {
      expression: sql.ref(RECORD_SYSTEM_COLUMNS[field]),
      kind: SYSTEM_FIELD_KINDS[field],
    };
  }
  const column = type.root.columnsByField.get(path);
  const kind = column === undefined ? undefined : queryKindOfField(column.field);
  if (column === undefined || kind === undefined) {
    throw filterRefused(DOCUMENT_ERROR_MESSAGES.UNSUPPORTED_FIELD);
  }
  return { expression: sql.ref(column.name), kind };
}

function escapeLike(raw: string): string {
  return raw.replace(LIKE_SPECIALS_PATTERN, '\\$&');
}

/** A key with `choices` takes each choice's position as its value, and only the equality operators. */
function typedValuesOf(target: QueryColumn, clause: FilterClause): FilterValue[] {
  if (target.choices === undefined) return typedFilterValues(target.kind, clause);
  const { choices } = target;
  if (!CHOICE_OPERATORS.includes(clause.op)) {
    throw filterRefused(DOCUMENT_ERROR_MESSAGES.UNSUPPORTED_OPERATOR);
  }
  return clause.values.map((raw) => {
    const position = choices.indexOf(raw);
    if (position < 0) throw filterRefused(DOCUMENT_ERROR_MESSAGES.INVALID_VALUE);
    return position;
  });
}

/**
 * One filter as parameterized SQL: the column comes from the registry plan
 * (`queryColumnOf`), the operator from a fixed switch, and every value is a
 * bind parameter (`contains` has its LIKE wildcards escaped).
 * @throws DomainError (invalid_input) on an operator or value the field cannot take.
 */
export function filterExpression(target: QueryColumn, clause: FilterClause): Expression<SqlBool> {
  const typed = typedValuesOf(target, clause);
  const column = target.expression;
  const [first] = typed;
  switch (clause.op) {
    case 'in':
      return sql<SqlBool>`${column} in (${sql.join(typed)})`;
    case 'eq':
      return sql<SqlBool>`${column} = ${first}`;
    // NULL is not equal to the value, so `ne` keeps those rows.
    case 'ne':
      return sql<SqlBool>`${column} is distinct from ${first}`;
    case 'gt':
      return sql<SqlBool>`${column} > ${first}`;
    case 'gte':
      return sql<SqlBool>`${column} >= ${first}`;
    case 'lt':
      return sql<SqlBool>`${column} < ${first}`;
    case 'lte':
      return sql<SqlBool>`${column} <= ${first}`;
    case 'contains':
      return sql<SqlBool>`${column} ilike ${`%${escapeLike(String(first))}%`}`;
    // NULL does not contain the text, so `ncontains` keeps those rows.
    case 'ncontains':
      return sql<SqlBool>`(${column} is null or ${column} not ilike ${`%${escapeLike(String(first))}%`})`;
    case 'between':
      return sql<SqlBool>`(${column} >= ${first} and ${column} <= ${typed[1]})`;
    // NULL is in no range, so `nbetween` keeps those rows.
    case 'nbetween':
      return sql<SqlBool>`(${column} is null or ${column} < ${first} or ${column} > ${typed[1]})`;
  }
}

/**
 * The list's conditions as one SQL expression, or null for none. A clause
 * with `join: 'or'` starts a new group, so `A and B or C` is `(A and B) or (C)`
 * (and binds before or). The caller ANDs the result with the status and the
 * actor's row conditions, so no group can return a row those exclude.
 * @throws DomainError (invalid_input) on an operator or value a field cannot take.
 */
export function filterGroupsExpression(
  type: RegisteredContentType,
  clauses: readonly FilterClause[],
): Expression<SqlBool> | null {
  const groups: Expression<SqlBool>[][] = [];
  for (const clause of clauses) {
    const expression = filterExpression(queryColumnOf(type, clause.path), clause);
    const last = groups.at(-1);
    if (last === undefined || clause.join === 'or') groups.push([expression]);
    else last.push(expression);
  }
  if (groups.length === 0) return null;
  const grouped = groups.map((group) => sql<SqlBool>`(${sql.join(group, sql` and `)})`);
  return sql<SqlBool>`(${sql.join(grouped, sql` or `)})`;
}

/** Column and direction of a sort key, in query order. */
export function sortTarget(
  type: RegisteredContentType,
  key: SortKey,
): QueryColumn & { direction: SortKey['direction'] } {
  return { ...queryColumnOf(type, key.path), direction: key.direction };
}

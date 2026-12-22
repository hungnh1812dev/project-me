import type { ContentTypeField } from '@features/content-types';
import type { ListCondition } from '@features/content/api/Content.api';
import {
  LIST_FILTER_METHODS,
  LIST_ID_KEY,
  LIST_PUBLISH_STATE_KEY,
  LIST_UPDATED_KEY,
  type ListFilterKind,
  type ListFilterMethod,
  type ListJoin,
} from '@features/content/Content.constants';

/** A column a filter row may compare: its list key (the API path) and what its value is. */
export interface FilterColumn {
  key: string;
  kind: ListFilterKind;
}

/** One filter row as the bar shows it; `values` hold what the user typed or picked (a day is `YYYY-MM-DD`). */
export interface FilterRow {
  id: string;
  /** How the row joins the one before it; the first row's join is not used. */
  join: ListJoin;
  columnKey: string;
  methodId: string;
  values: readonly string[];
}

/** The filter kind of each cms-api condition kind a field reports; a kind absent here cannot be filtered. */
const FILTER_KIND_BY_CONDITION_KIND: Readonly<Record<string, ListFilterKind>> = {
  string: 'text',
  integer: 'number',
  decimal: 'number',
  date: 'date',
  datetime: 'datetime',
  boolean: 'choice',
};

/** Kinds whose value is typed, so it applies after typing pauses; the other kinds apply at once. */
const TYPED_KINDS: ReadonlySet<ListFilterKind> = new Set(['text', 'number']);

/** Kinds whose value is a calendar day. */
const DAY_KINDS: ReadonlySet<ListFilterKind> = new Set(['date', 'datetime']);

/** The one method taking two values in the bar (a range of two days). */
const RANGE_METHOD_ID = 'between';

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Which edge of its local day each value of a date-time method sends; the day index follows the value index. */
const DAY_EDGES: Readonly<Record<string, readonly ('start' | 'end')[]>> = {
  on: ['start', 'end'],
  notOn: ['start', 'end'],
  between: ['start', 'end'],
  before: ['start'],
  onOrAfter: ['start'],
  after: ['end'],
  onOrBefore: ['end'],
};

/** The columns a filter may use: ID, the value columns, Status when shown, and Updated (CE-21). */
export function filterColumnsOf(
  valueFields: readonly ContentTypeField[],
  showPublishState: boolean,
): FilterColumn[] {
  const fieldColumns = valueFields.flatMap((field): FilterColumn[] => {
    const kind =
      field.conditionKind === null ? undefined : FILTER_KIND_BY_CONDITION_KIND[field.conditionKind];
    return kind === undefined ? [] : [{ key: field.path, kind }];
  });
  return [
    { key: LIST_ID_KEY, kind: 'number' },
    ...fieldColumns,
    ...(showPublishState ? [{ key: LIST_PUBLISH_STATE_KEY, kind: 'choice' } as const] : []),
    { key: LIST_UPDATED_KEY, kind: 'datetime' },
  ];
}

export function isTypedFilterKind(kind: ListFilterKind): boolean {
  return TYPED_KINDS.has(kind);
}

export function filterMethodOf(
  kind: ListFilterKind,
  methodId: string,
): ListFilterMethod | undefined {
  return LIST_FILTER_METHODS[kind].find((candidate) => candidate.id === methodId);
}

/** How many values the bar asks for: two for a range of days, else one. */
export function valueInputCountOf(methodId: string): number {
  return methodId === RANGE_METHOD_ID ? 2 : 1;
}

function emptyValuesOf(methodId: string): string[] {
  return Array.from({ length: valueInputCountOf(methodId) }, () => '');
}

function firstMethodIdOf(kind: ListFilterKind): string {
  return LIST_FILTER_METHODS[kind][0]?.id ?? '';
}

/** A new row on a column: its first method and no value yet. */
export function newFilterRow(id: string, column: FilterColumn, join: ListJoin): FilterRow {
  const methodId = firstMethodIdOf(column.kind);
  return { id, join, columnKey: column.key, methodId, values: emptyValuesOf(methodId) };
}

/** A typed or chosen value fits another column only when both hold the same sort of value. */
function holdsSameValues(from: ListFilterKind, to: ListFilterKind): boolean {
  if (DAY_KINDS.has(from) && DAY_KINDS.has(to)) return true;
  return from === to && from !== 'choice';
}

/**
 * The row on another column: the method stays when the new kind has it, otherwise the new
 * kind's first method; the value stays only when the new column takes the same sort of value.
 */
export function changeFilterColumn(
  row: FilterRow,
  from: FilterColumn,
  to: FilterColumn,
): FilterRow {
  const methodId = filterMethodOf(to.kind, row.methodId) ? row.methodId : firstMethodIdOf(to.kind);
  const keepsValues = holdsSameValues(from.kind, to.kind) && methodId === row.methodId;
  return {
    ...row,
    columnKey: to.key,
    methodId,
    values: keepsValues ? row.values : emptyValuesOf(methodId),
  };
}

/** The row with another method; the typed value stays and the number of values fits the method. */
export function changeFilterMethod(row: FilterRow, methodId: string): FilterRow {
  const count = valueInputCountOf(methodId);
  const values = Array.from({ length: count }, (_, index) => row.values[index] ?? '');
  return { ...row, methodId, values };
}

function isValueFilled(kind: ListFilterKind, value: string): boolean {
  if (value.trim() === '') return false;
  if (kind === 'number') return Number.isFinite(Number(value));
  if (DAY_KINDS.has(kind)) return DAY_PATTERN.test(value);
  return true;
}

/** A row with a method and every value it needs; an incomplete row is not applied (CE-21). */
export function isFilterRowComplete(row: FilterRow, column: FilterColumn): boolean {
  if (filterMethodOf(column.kind, row.methodId) === undefined) return false;
  const count = valueInputCountOf(row.methodId);
  return (
    row.values.length >= count &&
    row.values.slice(0, count).every((value) => isValueFilled(column.kind, value))
  );
}

function localDayEdgeInstant(day: string, edge: 'start' | 'end'): string {
  const [, year = '', month = '', date = ''] = DAY_PATTERN.exec(day) ?? [];
  const startOfDay = new Date(Number(year), Number(month) - 1, Number(date));
  if (edge === 'start') return startOfDay.toISOString();
  const startOfNextDay = new Date(Number(year), Number(month) - 1, Number(date) + 1);
  return new Date(startOfNextDay.getTime() - 1).toISOString();
}

/** The values sent for a row: a date-time day becomes the instants of its local start and end. */
function apiValuesOf(row: FilterRow, kind: ListFilterKind, method: ListFilterMethod): string[] {
  if (kind !== 'datetime') return row.values.slice(0, method.valueCount);
  const edges = DAY_EDGES[row.methodId] ?? [];
  return edges.map((edge, index) => {
    const day = row.values[Math.min(index, valueInputCountOf(row.methodId) - 1)] ?? '';
    return localDayEdgeInstant(day, edge);
  });
}

/**
 * The API conditions of the rows: an incomplete row is skipped, and the first one applied
 * joins with `and` whatever its own connector says.
 */
export function conditionsOf(
  rows: readonly FilterRow[],
  columns: readonly FilterColumn[],
): ListCondition[] {
  const conditions: ListCondition[] = [];
  for (const row of rows) {
    const column = columns.find((candidate) => candidate.key === row.columnKey);
    const method = column === undefined ? undefined : filterMethodOf(column.kind, row.methodId);
    if (column === undefined || method === undefined || !isFilterRowComplete(row, column)) continue;
    conditions.push({
      join: conditions.length === 0 ? 'and' : row.join,
      path: column.key,
      op: method.operator,
      values: apiValuesOf(row, column.kind, method),
    });
  }
  return conditions;
}

/** The rows grouped as the API reads them: an `or` starts a new group, rows joined by `and` stay together. */
export function filterGroupsOf(rows: readonly FilterRow[]): FilterRow[][] {
  const groups: FilterRow[][] = [];
  rows.forEach((row, index) => {
    const current = groups[groups.length - 1];
    if (index === 0 || row.join === 'or' || current === undefined) groups.push([row]);
    else current.push(row);
  });
  return groups;
}

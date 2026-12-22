import type { ContentTypeField } from '@features/content-types';
import { LIST_FILTER_METHODS } from '@features/content/Content.constants';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  changeFilterColumn,
  changeFilterMethod,
  conditionsOf,
  filterColumnsOf,
  filterGroupsOf,
  isFilterRowComplete,
  newFilterRow,
  type FilterColumn,
  type FilterRow,
} from './ListFilter.rules';

const ID: FilterColumn = { key: 'id', kind: 'number' };
const TITLE: FilterColumn = { key: 'title', kind: 'text' };
const STATUS: FilterColumn = { key: 'publishState', kind: 'choice' };
const UPDATED: FilterColumn = { key: 'updatedAt', kind: 'datetime' };
const BORN: FilterColumn = { key: 'born', kind: 'date' };
const COLUMNS = [ID, TITLE, STATUS, UPDATED, BORN];

function field(path: string, conditionKind: string | null): ContentTypeField {
  return {
    path,
    type: 'string',
    system: false,
    component: false,
    repeatable: false,
    rootScalar: true,
    conditionKind,
    sensitive: false,
  };
}

function row(
  id: string,
  column: FilterColumn,
  methodId: string,
  values: string[],
  join: FilterRow['join'] = 'and',
): FilterRow {
  return { id, join, columnKey: column.key, methodId, values };
}

describe('filterColumnsOf', () => {
  it('lists ID, the filterable value columns, Status when shown, and Updated', () => {
    const fields = [
      field('title', 'string'),
      field('views', 'integer'),
      field('price', 'decimal'),
      field('born', 'date'),
      field('seen', 'datetime'),
      field('featured', 'boolean'),
      field('token', 'uuid'),
      field('legacy', null),
    ];
    expect(filterColumnsOf(fields, true)).toEqual([
      { key: 'id', kind: 'number' },
      { key: 'title', kind: 'text' },
      { key: 'views', kind: 'number' },
      { key: 'price', kind: 'number' },
      { key: 'born', kind: 'date' },
      { key: 'seen', kind: 'datetime' },
      { key: 'featured', kind: 'choice' },
      { key: 'publishState', kind: 'choice' },
      { key: 'updatedAt', kind: 'datetime' },
    ]);
  });

  it('leaves Status out when the list does not show it', () => {
    expect(filterColumnsOf([], false).map((column) => column.key)).toEqual(['id', 'updatedAt']);
  });
});

describe('filter methods of a kind', () => {
  it('lists the methods of CE-21 for each kind', () => {
    const idsOf = (kind: keyof typeof LIST_FILTER_METHODS) =>
      LIST_FILTER_METHODS[kind].map((method) => method.id);
    expect(idsOf('text')).toEqual(['contains', 'notContains', 'is', 'isNot']);
    expect(idsOf('number')).toEqual([
      'equals',
      'notEquals',
      'greaterThan',
      'greaterOrEqual',
      'lessThan',
      'lessOrEqual',
    ]);
    expect(idsOf('date')).toEqual([
      'on',
      'notOn',
      'before',
      'after',
      'onOrBefore',
      'onOrAfter',
      'between',
    ]);
    expect(idsOf('datetime')).toEqual(idsOf('date'));
    expect(idsOf('choice')).toEqual(['is', 'isNot']);
  });
});

describe('newFilterRow and isFilterRowComplete', () => {
  it('starts on the first method with no value, so it is incomplete', () => {
    const created = newFilterRow('a', TITLE, 'and');
    expect(created).toEqual({
      id: 'a',
      join: 'and',
      columnKey: 'title',
      methodId: 'contains',
      values: [''],
    });
    expect(isFilterRowComplete(created, TITLE)).toBe(false);
  });

  it('needs a number, a day, or a non-blank text as the column kind says', () => {
    expect(isFilterRowComplete(row('a', TITLE, 'contains', ['  ']), TITLE)).toBe(false);
    expect(isFilterRowComplete(row('a', TITLE, 'contains', ['x']), TITLE)).toBe(true);
    expect(isFilterRowComplete(row('a', ID, 'equals', ['-']), ID)).toBe(false);
    expect(isFilterRowComplete(row('a', ID, 'equals', ['12']), ID)).toBe(true);
    expect(isFilterRowComplete(row('a', UPDATED, 'on', ['21/12']), UPDATED)).toBe(false);
    expect(isFilterRowComplete(row('a', UPDATED, 'on', ['2026-12-21']), UPDATED)).toBe(true);
    expect(isFilterRowComplete(row('a', STATUS, 'is', ['']), STATUS)).toBe(false);
  });

  it('needs both days for "between"', () => {
    expect(isFilterRowComplete(row('a', UPDATED, 'between', ['2026-12-01', '']), UPDATED)).toBe(
      false,
    );
    expect(
      isFilterRowComplete(row('a', UPDATED, 'between', ['2026-12-01', '2026-12-03']), UPDATED),
    ).toBe(true);
  });

  it('is incomplete when its method does not exist for the column', () => {
    expect(isFilterRowComplete(row('a', ID, 'contains', ['1']), ID)).toBe(false);
  });
});

describe('changeFilterColumn', () => {
  it('keeps the method and the value between columns of the same kind', () => {
    const changed = changeFilterColumn(row('a', ID, 'greaterThan', ['5']), ID, {
      key: 'views',
      kind: 'number',
    });
    expect(changed).toMatchObject({ columnKey: 'views', methodId: 'greaterThan', values: ['5'] });
  });

  it('keeps the method but clears the value when the kind changes and still has the method', () => {
    const changed = changeFilterColumn(row('a', TITLE, 'is', ['x']), TITLE, STATUS);
    expect(changed).toMatchObject({ columnKey: 'publishState', methodId: 'is', values: [''] });
  });

  it('goes to the first method of the new kind and clears the value when the method is gone', () => {
    const changed = changeFilterColumn(row('a', TITLE, 'contains', ['x']), TITLE, ID);
    expect(changed).toMatchObject({ columnKey: 'id', methodId: 'equals', values: [''] });
  });

  it('keeps a day between a date and a date-time column', () => {
    const changed = changeFilterColumn(row('a', BORN, 'before', ['2026-12-01']), BORN, UPDATED);
    expect(changed).toMatchObject({ methodId: 'before', values: ['2026-12-01'] });
  });

  it('clears the choice when moving between two choice columns', () => {
    const featured: FilterColumn = { key: 'featured', kind: 'choice' };
    const changed = changeFilterColumn(row('a', STATUS, 'is', ['draft']), STATUS, featured);
    expect(changed.values).toEqual(['']);
  });
});

describe('changeFilterMethod', () => {
  it('asks for two days on "between" and keeps the first one typed', () => {
    const changed = changeFilterMethod(row('a', UPDATED, 'on', ['2026-12-01']), 'between');
    expect(changed.values).toEqual(['2026-12-01', '']);
  });

  it('drops the second day when the method takes one', () => {
    const changed = changeFilterMethod(
      row('a', UPDATED, 'between', ['2026-12-01', '2026-12-03']),
      'before',
    );
    expect(changed.values).toEqual(['2026-12-01']);
  });
});

describe('conditionsOf', () => {
  it('sends the path, API operator and value of each complete row', () => {
    const rows = [
      row('a', TITLE, 'notContains', ['draft']),
      row('b', ID, 'greaterOrEqual', ['10']),
      row('c', STATUS, 'isNot', ['published'], 'or'),
    ];
    expect(conditionsOf(rows, COLUMNS)).toEqual([
      { join: 'and', path: 'title', op: 'ncontains', values: ['draft'] },
      { join: 'and', path: 'id', op: 'gte', values: ['10'] },
      { join: 'or', path: 'publishState', op: 'ne', values: ['published'] },
    ]);
  });

  it('skips empty and incomplete rows, and the first applied row joins with and', () => {
    const rows = [
      row('a', TITLE, 'contains', [''], 'and'),
      row('b', ID, 'equals', ['3'], 'or'),
      row('c', TITLE, 'contains', ['   '], 'and'),
      row('d', ID, 'lessThan', ['9'], 'or'),
    ];
    expect(conditionsOf(rows, COLUMNS)).toEqual([
      { join: 'and', path: 'id', op: 'eq', values: ['3'] },
      { join: 'or', path: 'id', op: 'lt', values: ['9'] },
    ]);
  });

  it('skips a row whose column is not in the list', () => {
    const rows = [row('a', { key: 'gone', kind: 'text' }, 'contains', ['x'])];
    expect(conditionsOf(rows, COLUMNS)).toEqual([]);
  });

  it('sends a date-only day as the day', () => {
    expect(conditionsOf([row('a', BORN, 'on', ['2026-12-21'])], COLUMNS)).toEqual([
      { join: 'and', path: 'born', op: 'eq', values: ['2026-12-21'] },
    ]);
    expect(
      conditionsOf([row('a', BORN, 'between', ['2026-12-01', '2026-12-03'])], COLUMNS),
    ).toEqual([{ join: 'and', path: 'born', op: 'between', values: ['2026-12-01', '2026-12-03'] }]);
  });
});

describe('conditionsOf: a date-time day in the browser time zone', () => {
  const zone = process.env.TZ;
  beforeEach(() => {
    process.env.TZ = 'America/New_York';
  });
  afterEach(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  const dayCondition = (methodId: string, values: string[]) =>
    conditionsOf([row('a', UPDATED, methodId, values)], COLUMNS)[0];

  it('turns "on" a day into its local start and last millisecond', () => {
    expect(dayCondition('on', ['2026-12-21'])).toEqual({
      join: 'and',
      path: 'updatedAt',
      op: 'between',
      values: ['2026-12-21T05:00:00.000Z', '2026-12-22T04:59:59.999Z'],
    });
    expect(dayCondition('notOn', ['2026-12-21'])).toMatchObject({
      op: 'nbetween',
      values: ['2026-12-21T05:00:00.000Z', '2026-12-22T04:59:59.999Z'],
    });
  });

  it('puts "before" at the start of the day and "after" at its end', () => {
    expect(dayCondition('before', ['2026-12-21'])).toMatchObject({
      op: 'lt',
      values: ['2026-12-21T05:00:00.000Z'],
    });
    expect(dayCondition('after', ['2026-12-21'])).toMatchObject({
      op: 'gt',
      values: ['2026-12-22T04:59:59.999Z'],
    });
    expect(dayCondition('onOrBefore', ['2026-12-21'])).toMatchObject({
      op: 'lte',
      values: ['2026-12-22T04:59:59.999Z'],
    });
    expect(dayCondition('onOrAfter', ['2026-12-21'])).toMatchObject({
      op: 'gte',
      values: ['2026-12-21T05:00:00.000Z'],
    });
  });

  it('runs "between" from the start of the first day to the end of the second', () => {
    expect(dayCondition('between', ['2026-12-21', '2026-12-23'])).toMatchObject({
      op: 'between',
      values: ['2026-12-21T05:00:00.000Z', '2026-12-24T04:59:59.999Z'],
    });
  });

  it('keeps a day just around midnight in its local day', () => {
    // 23:30 local on 21 Dec is 04:30 UTC on 22 Dec, inside the local day of the 21st.
    const [from, to] = dayCondition('on', ['2026-12-21'])?.values ?? [];
    const savedAt = Date.parse('2026-12-22T04:30:00.000Z');
    expect(savedAt).toBeGreaterThanOrEqual(Date.parse(from ?? ''));
    expect(savedAt).toBeLessThanOrEqual(Date.parse(to ?? ''));
  });

  it('gives a 23-hour day its true end when the clocks go forward', () => {
    expect(dayCondition('on', ['2026-03-08'])).toMatchObject({
      values: ['2026-03-08T05:00:00.000Z', '2026-03-09T03:59:59.999Z'],
    });
  });

  it('gives a 25-hour day its true end when the clocks go back', () => {
    expect(dayCondition('on', ['2026-11-01'])).toMatchObject({
      values: ['2026-11-01T04:00:00.000Z', '2026-11-02T04:59:59.999Z'],
    });
  });
});

describe('filterGroupsOf', () => {
  it('groups rows joined by and, and starts a group at each or', () => {
    const rows = [
      row('a', ID, 'equals', ['1']),
      row('b', ID, 'equals', ['2'], 'and'),
      row('c', ID, 'equals', ['3'], 'or'),
    ];
    expect(filterGroupsOf(rows).map((group) => group.map((item) => item.id))).toEqual([
      ['a', 'b'],
      ['c'],
    ]);
  });

  it('ignores the connector of the first row and shows no group for no rows', () => {
    expect(filterGroupsOf([row('a', ID, 'equals', ['1'], 'or')])).toHaveLength(1);
    expect(filterGroupsOf([])).toEqual([]);
  });

  it('reads A AND B OR C as (A AND B) OR C', () => {
    const rows = [
      row('a', ID, 'equals', ['1']),
      row('b', ID, 'equals', ['2'], 'and'),
      row('c', ID, 'equals', ['3'], 'or'),
      row('d', ID, 'equals', ['4'], 'and'),
    ];
    expect(filterGroupsOf(rows).map((group) => group.length)).toEqual([2, 2]);
  });
});

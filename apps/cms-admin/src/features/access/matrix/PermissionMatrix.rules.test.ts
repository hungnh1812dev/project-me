import type { ContentTypeField } from '../../content-types';
import type { PermissionRow } from '../api/Access.api';
import {
  actionsFor,
  cellIssues,
  cellsAt,
  fieldListKindOf,
  masksSensitiveFields,
  matrixFromRows,
  nonSensitiveFieldPaths,
  parseConditions,
  sameMatrix,
  serializeMatrix,
  setConditionsText,
  setFieldList,
  subjectOrder,
  toggleCell,
  toggleField,
} from './PermissionMatrix.rules';

function row(
  subject: string,
  action: PermissionRow['action'],
  extra: Partial<PermissionRow> = {},
): PermissionRow {
  return {
    subject,
    action,
    readableFields: null,
    writableFields: null,
    conditions: null,
    ...extra,
  };
}

describe('permission matrix model', () => {
  it('round-trips rows and keeps extra rows of a cell unchanged', () => {
    const rows = [
      row('article', 'read', { readableFields: ['title'] }),
      row('article', 'read', { conditions: { all: [] } }),
      row('roles', 'read'),
    ];
    const state = matrixFromRows(rows);
    const { rows: out } = serializeMatrix(state, ['article', 'roles']);
    expect(out).toHaveLength(3);
    expect(out[0]?.readableFields).toEqual(['title']);
    expect(out[1]?.conditions).toEqual({ all: [] });
  });

  it('grants a new cell with all fields and no conditions, and revokes it', () => {
    const ref = { subject: 'article', action: 'update' } as const;
    const granted = toggleCell({}, ref, true);
    expect(serializeMatrix(granted, ['article']).rows).toEqual([row('article', 'update')]);
    expect(serializeMatrix(toggleCell(granted, ref, false), ['article']).rows).toEqual([]);
  });

  it('only edits the first row of a cell', () => {
    const ref = { subject: 'article', action: 'read' } as const;
    const state = matrixFromRows([row('article', 'read'), row('article', 'read')]);
    const next = setFieldList(state, ref, 'readableFields', ['title']);
    const { rows } = serializeMatrix(next, ['article']);
    expect(rows[0]?.readableFields).toEqual(['title']);
    expect(rows[1]?.readableFields).toBeNull();
  });

  it('parses conditions text on save and flags invalid JSON', () => {
    const ref = { subject: 'article', action: 'read' } as const;
    const base = toggleCell({}, ref, true);
    const good = serializeMatrix(setConditionsText(base, ref, '{"all":[]}'), ['article']);
    expect(good.rows[0]?.conditions).toEqual({ all: [] });
    const bad = serializeMatrix(setConditionsText(base, ref, '{oops'), ['article']);
    expect(bad.invalidConditions).toEqual([ref]);
    expect(parseConditions('   ')).toEqual({ ok: true, value: null });
  });

  it('detects unsaved changes', () => {
    const ref = { subject: 'article', action: 'read' } as const;
    const base = matrixFromRows([row('article', 'read')]);
    expect(sameMatrix(base, matrixFromRows([row('article', 'read')]), ['article'])).toBe(true);
    expect(sameMatrix(base, toggleCell(base, ref, false), ['article'])).toBe(false);
    expect(sameMatrix(base, setConditionsText(base, ref, '{"a":1}'), ['article'])).toBe(false);
  });

  it('orders subjects and keeps unknown slugs from the rows', () => {
    const state = matrixFromRows([row('gone', 'read')]);
    const order = subjectOrder(state, ['article']);
    expect(order.content).toEqual(['*', 'article', 'gone']);
    expect(order.system).toContain('accounts');
  });

  it('knows which field list a row carries', () => {
    expect(fieldListKindOf('article', 'read')).toBe('readableFields');
    expect(fieldListKindOf('article', 'update')).toBe('writableFields');
    expect(fieldListKindOf('article', 'delete')).toBeNull();
    expect(fieldListKindOf('*', 'read')).toBeNull();
    expect(fieldListKindOf('accounts', 'read')).toBeNull();
  });

  it('maps API issue and index positions back to cells', () => {
    const cells = [
      { subject: 'article', action: 'read' },
      { subject: 'roles', action: 'update' },
    ] as const;
    const issues = cellIssues([{ path: [1, 'conditions'], message: 'bad' }], cells);
    expect([...issues.values()]).toEqual([['bad']]);
    expect(cellsAt([0, 9], cells).size).toBe(1);
  });

  it('a component path covers its subtree', () => {
    expect(toggleField(['a.b', 'c'], 'a', true)).toEqual(['c', 'a']);
    expect(toggleField(['a'], 'a', false)).toEqual([]);
  });
});

describe('actionsFor the reviewer role', () => {
  it('offers only read on content, media, roles, accounts, backups and activity_stats', () => {
    for (const subject of [
      '*',
      'article',
      'media',
      'roles',
      'accounts',
      'backups',
      'activity_stats',
    ]) {
      expect(actionsFor(subject, 'reviewer')).toEqual(['read']);
    }
  });
  it('keeps every action for another role', () => {
    expect(actionsFor('media', 'admin')).toEqual(['read', 'create', 'update', 'delete']);
    expect(actionsFor('article')).toContain('create');
  });
  it.each(['backups', 'activity_stats'])('knows the %s subject as read only', (subject) => {
    expect(actionsFor(subject)).toEqual(['read']);
  });
});

const field = (path: string, extra: Partial<ContentTypeField> = {}) =>
  ({
    path,
    type: 'text',
    system: false,
    component: false,
    sensitive: false,
    ...extra,
  }) as ContentTypeField;

describe('masksSensitiveFields', () => {
  it('is true for public, guest and reviewer only', () => {
    expect(['public', 'guest', 'reviewer'].every(masksSensitiveFields)).toBe(true);
    expect(masksSensitiveFields('editor')).toBe(false);
    expect(masksSensitiveFields(undefined)).toBe(false);
  });
});

describe('nonSensitiveFieldPaths', () => {
  it('drops sensitive fields of a flat type, in order', () => {
    const fields = [field('name'), field('phone', { sensitive: true }), field('summary')];
    expect(nonSensitiveFieldPaths(fields)).toEqual(['name', 'summary']);
  });

  it('splits a group holding a sensitive child and keeps a clean group whole', () => {
    const fields = [
      field('title'),
      field('reference', { component: true }),
      field('reference.name'),
      field('reference.phone', { sensitive: true }),
      field('links', { component: true }),
      field('links.url'),
    ];
    expect(nonSensitiveFieldPaths(fields)).toEqual(['title', 'reference.name', 'links']);
  });

  it('drops a sensitive group with everything inside', () => {
    const fields = [field('secret', { component: true, sensitive: true }), field('secret.a')];
    expect(nonSensitiveFieldPaths(fields)).toEqual([]);
  });

  it('lists every top-level path when nothing is sensitive', () => {
    expect(nonSensitiveFieldPaths([field('a'), field('b')])).toEqual(['a', 'b']);
  });
});

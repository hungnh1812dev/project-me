import type { DataStep } from '../DataStep.rules';
import type {
  ComponentFieldDefinition,
  ContentTypeDefinition,
  FieldDefinition,
} from '../DefinitionSchema.rules';
import { keepDroppedTargets } from '../KeptTargets.rules';
import {
  buildSnapshot,
  hasSqlStatements,
  planMigration,
  renderMigrationSql,
} from '../SqlGenerator.rules';

const post = (fields: FieldDefinition[]): ContentTypeDefinition => ({
  slug: 'post',
  displayName: 'Post',
  kind: 'collection',
  draftAndPublish: true,
  fields,
});
const size = (...options: string[]): FieldDefinition => ({
  name: 'size',
  type: 'enumeration',
  options,
});
const component = (name: string, fields: FieldDefinition[]): ComponentFieldDefinition => ({
  name,
  type: 'component',
  component: name,
  repeatable: true,
  fields,
});
const TITLE: FieldDefinition = { name: 'title', type: 'text' };
const DATA_STEP: DataStep = { declarations: [], body: 'SELECT 1;' };

const diff = (before: FieldDefinition[], after: FieldDefinition[]) =>
  planMigration(buildSnapshot([post(before)]), [post(after)]);
const hex = (text: string) => Buffer.from(text, 'utf8').toString('hex');

describe('value checks of enumeration columns (CM-19)', () => {
  it.each<[string, FieldDefinition[], FieldDefinition[]]>([
    ['an option is added', [size('s')], [size('s', 'm')]],
    ['options are reordered', [size('s', 'm')], [size('m', 's')]],
    ['an enumeration becomes a text', [size('s')], [{ name: 'size', type: 'text' }]],
    ['the field is dropped', [TITLE, size('s')], [TITLE]],
    ['another key changes', [size('s')], [{ ...size('s'), displayName: 'Size' }]],
  ])('plans none when %s', (_name, before, after) => {
    expect(diff(before, after).valueChecks).toEqual([]);
  });

  it.each<[string, FieldDefinition]>([
    ['loses an option', size('s', 'm')],
    ['renames an option', size('m', 'S')],
    ['was a text', { name: 'size', type: 'text' }],
    ['was an integer', { name: 'size', type: 'integer' }],
  ])('plans one for a field that %s', (_name, before) => {
    expect(diff([before], [size('s')]).valueChecks).toEqual([
      { table: 'post', column: 'size', options: ['s'], parentTables: [], needsDataStep: false },
    ]);
  });

  it('writes a file for a plan with only a check, and deletes nothing', () => {
    const plan = diff([size('s', 'm')], [size('s')]);
    expect(hasSqlStatements(plan)).toBe(true);
    expect(plan.statements).toEqual([]);
    expect(plan.destructiveChanges).toEqual([]);
    expect(renderMigrationSql(plan)).not.toContain('Definition metadata only');
  });

  it('checks a new column only when a data step may have filled it', () => {
    const plan = diff([TITLE], [TITLE, size('s')]);
    expect(renderMigrationSql(plan)).not.toContain('Value check');
    expect(renderMigrationSql(plan, DATA_STEP)).toContain('-- Value check post.size: ["s"]');
  });

  it('joins a nested component up to the root document', () => {
    const tree = (field: FieldDefinition) => [component('tags', [component('links', [field])])];
    const plan = diff(tree(size('s', 'm')), tree(size('s')));
    expect(plan.valueChecks).toMatchObject([
      { table: 'post__tags__links', parentTables: ['post__tags', 'post'] },
    ]);
    expect(renderMigrationSql(plan)).toContain('t2."document_id"');
  });

  it('checks a renamed component table under its new name', () => {
    const before = component('tags', [size('s', 'm')]);
    const after = { ...component('tags', [size('s')]), component: 'labels' };
    expect(diff([before], [after]).valueChecks).toMatchObject([
      { table: 'post__labels', needsDataStep: false },
    ]);
  });

  it('puts the check after the data step and the type change', () => {
    const plan = diff([{ name: 'size', type: 'integer' }], [size('1')]);
    const sql = renderMigrationSql(plan, DATA_STEP);
    expect(sql.indexOf('-- Data step (end)')).toBeLessThan(sql.indexOf('ALTER COLUMN "size"'));
    expect(sql.indexOf('ALTER COLUMN "size"')).toBeLessThan(sql.indexOf('DO $value_check$'));
    expect(sql.trimEnd().endsWith('$value_check$;')).toBe(true);
  });

  it('keeps the checks of a save that keeps the dropped columns', () => {
    const plan = diff([TITLE, size('s', 'm')], [size('s')]);
    const kept = renderMigrationSql(keepDroppedTargets(plan));
    expect(kept).not.toContain('DROP COLUMN');
    expect(kept).toContain('DO $value_check$');
  });

  it.each([
    "it's",
    "'; DROP TABLE content.post; --",
    '$value_check$; DROP TABLE content.post;',
    '$$',
    'back\\slash',
    '100%',
    'two\nlines\r; SELECT 1;',
    'đỏ 😀',
  ])('writes the option %j as hex only, and in one comment line', (option) => {
    const sql = renderMigrationSql(diff([size(option, 'gone')], [size(option)]));
    const comments = sql.split('\n').filter((line) => line.startsWith('-- Value check'));
    expect(comments).toEqual([`-- Value check post.size: ${JSON.stringify([option])}`]);
    const block = sql.slice(sql.indexOf('DO $value_check$'));
    expect(block).toContain(`decode('${hex(option)}', 'hex')`);
    expect(block).not.toContain(option);
    expect(block.match(/\$value_check\$/g)).toHaveLength(2);
  });
});

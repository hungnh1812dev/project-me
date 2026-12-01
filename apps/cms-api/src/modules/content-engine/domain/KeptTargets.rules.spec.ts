import type { ContentTypeDefinition, FieldDefinition } from './DefinitionSchema.rules';
import {
  isSchemaOnlyAllowed,
  keepDroppedTargets,
  planKeptTargets,
  type KeptPlanInput,
  type KeptTarget,
} from './KeptTargets.rules';
import { buildSnapshot, planMigration, renderMigrationSql } from './SqlGenerator.rules';

function post(fields: FieldDefinition[]): ContentTypeDefinition {
  return { slug: 'post', displayName: 'Post', kind: 'collection', draftAndPublish: true, fields };
}

const TITLE: FieldDefinition = { name: 'title', type: 'string' };

function tags(component: string, children: FieldDefinition[] = []): FieldDefinition {
  return {
    name: 'tags',
    type: 'component',
    component,
    repeatable: true,
    fields: [{ name: 'label', type: 'string' }, ...children],
  };
}

function planWith(
  kept: KeptTarget[],
  before: ContentTypeDefinition[],
  after: ContentTypeDefinition[],
) {
  return planMigration({ ...buildSnapshot(before), kept }, after);
}

function input(overrides: Partial<KeptPlanInput>): KeptPlanInput {
  return {
    previousKept: [],
    renamedTables: [],
    droppedTables: [],
    createdTables: [],
    addedColumns: [],
    ...overrides,
  };
}

describe('planKeptTargets', () => {
  it('keeps everything when no name is reused and no parent goes', () => {
    const kept = [{ target: 'post.legacy' }, { target: 'post__old', parent: 'post' }];
    expect(planKeptTargets(input({ previousKept: kept }))).toEqual({ drops: [], nextKept: kept });
  });

  it('carries a renamed table into the kept columns and the parent of kept tables', () => {
    const result = planKeptTargets(
      input({
        previousKept: [{ target: 'a.legacy' }, { target: 'a__old', parent: 'a' }],
        renamedTables: [{ from: 'a', to: 'b' }],
      }),
    );
    expect(result.drops).toEqual([]);
    expect(result.nextKept).toEqual([{ target: 'a__old', parent: 'b' }, { target: 'b.legacy' }]);
  });

  it('drops a kept table under a created name, kept tables below it first', () => {
    const result = planKeptTargets(
      input({
        previousKept: [
          { target: 'post__old', parent: 'post' },
          { target: 'post__old__deep', parent: 'post__old' },
          { target: 'post__other', parent: 'post' },
        ],
        createdTables: ['post__old'],
      }),
    );
    expect(result.drops.map(({ target }) => target)).toEqual(['post__old__deep', 'post__old']);
    expect(result.drops.every(({ ddl }) => ddl !== null)).toBe(true);
    expect(result.nextKept).toEqual([{ target: 'post__other', parent: 'post' }]);
  });

  it('drops a kept column under an added column name', () => {
    const result = planKeptTargets(
      input({ previousKept: [{ target: 'post.legacy' }], addedColumns: ['post.legacy'] }),
    );
    expect(result.drops).toEqual([
      {
        target: 'post.legacy',
        description: 'Drop kept column post.legacy',
        ddl: { table: 'post', column: 'legacy' },
      },
    ]);
    expect(result.nextKept).toEqual([]);
  });

  it('drops the kept columns and tables of a dropped parent, two levels down, children first', () => {
    const result = planKeptTargets(
      input({
        previousKept: [
          { target: 'post__tags.gone' },
          { target: 'post__tags__old', parent: 'post__tags' },
          { target: 'post__tags__old__deep', parent: 'post__tags__old' },
          { target: 'page.legacy' },
        ],
        droppedTables: ['post__tags__links', 'post__tags'],
      }),
    );
    expect(result.drops).toEqual([
      expect.objectContaining({
        target: 'post__tags__old__deep',
        ddl: { table: 'post__tags__old__deep' },
      }),
      expect.objectContaining({ target: 'post__tags__old', ddl: { table: 'post__tags__old' } }),
      expect.objectContaining({ target: 'post__tags.gone', ddl: null }),
    ]);
    expect(result.nextKept).toEqual([{ target: 'page.legacy' }]);
  });
});

describe('kept targets in planMigration', () => {
  it('turns a reused column name into a drop-kept change dropped before the additive statements', () => {
    const plan = planWith(
      [{ target: 'post.legacy' }],
      [post([TITLE])],
      [post([TITLE, { name: 'legacy', type: 'string' }])],
    );
    expect(plan.keptDropStatements).toEqual(['ALTER TABLE "content"."post" DROP COLUMN "legacy";']);
    expect(plan.destructiveChanges).toEqual([
      { target: 'post.legacy', description: 'Drop kept column post.legacy', kind: 'drop-kept' },
    ]);
    expect(plan.nextSnapshot).not.toHaveProperty('kept');
    const sql = renderMigrationSql(plan);
    expect(sql.indexOf('DROP COLUMN "legacy"')).toBeLessThan(sql.indexOf('ADD COLUMN "legacy"'));
  });

  it('drops a kept table whose name a created table reuses, before the create', () => {
    const plan = planWith(
      [{ target: 'post__tags', parent: 'post' }],
      [post([TITLE])],
      [post([TITLE, tags('tags')])],
    );
    expect(plan.keptDropStatements).toEqual(['DROP TABLE "content"."post__tags";']);
    const sql = renderMigrationSql(plan);
    expect(sql.indexOf('DROP TABLE "content"."post__tags"')).toBeLessThan(
      sql.indexOf('CREATE TABLE "content"."post__tags"'),
    );
  });

  it('drops a kept table whose name a renamed table takes', () => {
    const plan = planWith(
      [{ target: 'post__labels', parent: 'post' }],
      [post([TITLE, tags('tags')])],
      [post([TITLE, tags('labels')])],
    );
    expect(plan.renamedTables).toEqual(['post__tags -> post__labels']);
    expect(plan.keptDropStatements).toEqual(['DROP TABLE "content"."post__labels";']);
  });

  it('carries kept entries of a renamed table with its new name', () => {
    const plan = planWith(
      [{ target: 'post__tags.gone' }, { target: 'post__tags__old', parent: 'post__tags' }],
      [post([TITLE, tags('tags')])],
      [post([TITLE, tags('labels')])],
    );
    expect(plan.keptDropStatements).toEqual([]);
    expect(plan.nextSnapshot.kept).toEqual([
      { target: 'post__labels.gone' },
      { target: 'post__tags__old', parent: 'post__labels' },
    ]);
  });

  it('drops a kept child before the parent table it hangs on is dropped', () => {
    const plan = planWith(
      [{ target: 'post__tags__old', parent: 'post__tags' }, { target: 'post__tags.gone' }],
      [post([TITLE, tags('tags')])],
      [post([TITLE])],
    );
    expect(plan.keptDropStatements).toEqual(['DROP TABLE "content"."post__tags__old";']);
    expect(plan.destructiveChanges.map(({ target, kind }) => `${kind} ${target}`)).toEqual([
      'drop-table post__tags',
      'drop-kept post__tags__old',
      'drop-kept post__tags.gone',
    ]);
    const sql = renderMigrationSql(plan);
    expect(sql.indexOf('DROP TABLE "content"."post__tags__old"')).toBeLessThan(
      sql.indexOf('DROP TABLE "content"."post__tags";'),
    );
  });

  it('writes the metadata-only note only when no statement of any kind exists', () => {
    const plan = planWith(
      [{ target: 'post.legacy' }],
      [post([TITLE])],
      [post([TITLE, { name: 'legacy', type: 'string' }])],
    );
    expect(renderMigrationSql(plan)).not.toContain('metadata only');
  });
});

describe('isSchemaOnlyAllowed and keepDroppedTargets', () => {
  const WITH_TAGS = post([TITLE, { name: 'body', type: 'string' }, tags('tags')]);

  it('allows a plan of dropped columns and tables only', () => {
    const plan = planWith([], [WITH_TAGS], [post([TITLE])]);
    expect(plan.destructiveChanges.map(({ kind }) => kind)).toEqual(['drop-column', 'drop-table']);
    expect(isSchemaOnlyAllowed(plan)).toBe(true);
  });

  it('refuses a plan with no destructive change, a type change or a drop-kept', () => {
    expect(isSchemaOnlyAllowed(planWith([], [post([TITLE])], [post([TITLE, tags('tags')])]))).toBe(
      false,
    );
    const typeChange = planWith([], [post([TITLE])], [post([{ name: 'title', type: 'integer' }])]);
    expect(typeChange.destructiveChanges.map(({ kind }) => kind)).toEqual(['change-type']);
    expect(isSchemaOnlyAllowed(typeChange)).toBe(false);
    const reuse = planWith([{ target: 'post.body' }], [post([TITLE])], [WITH_TAGS]);
    expect(isSchemaOnlyAllowed(reuse)).toBe(false);
  });

  it('keeps the dropped targets: no dropping statement, the kept list grows with parents', () => {
    const plan = planWith([{ target: 'post.old' }], [WITH_TAGS], [post([TITLE])]);
    const kept = keepDroppedTargets(plan);
    expect(kept.destructiveStatements).toEqual([]);
    expect(kept.destructiveChanges).toEqual(plan.destructiveChanges);
    expect(kept.nextSnapshot.kept).toEqual([
      { target: 'post.body' },
      { target: 'post.old' },
      { target: 'post__tags', parent: 'post' },
    ]);
    expect(plan.destructiveStatements).not.toEqual([]);
  });

  it('records the renamed name as the parent of a kept child', () => {
    const before = post([
      TITLE,
      tags(
        'tags',
        [tags('links')].map((f) => ({ ...f, name: 'links' })),
      ),
    ]);
    const after = post([TITLE, tags('labels')]);
    const plan = planWith([], [before], [after]);
    expect(keepDroppedTargets(plan).nextSnapshot.kept).toEqual([
      { target: 'post__tags__links', parent: 'post__labels' },
    ]);
  });

  it('throws on a plan that cannot be kept', () => {
    const plan = planWith([{ target: 'post.body' }], [post([TITLE])], [WITH_TAGS]);
    expect(() => keepDroppedTargets(plan)).toThrow(/cannot be kept/);
  });
});

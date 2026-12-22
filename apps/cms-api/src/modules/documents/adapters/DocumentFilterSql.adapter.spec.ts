import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely';

import { ARTICLE_DEFINITION } from '../../../../test/fixtures/Access.fixture';
import { DomainError } from '../../../common/errors/Domain.errors';
import { ContentTypeRegistry } from '../../content-engine';
import {
  filterExpression,
  filterGroupsExpression,
  queryColumnOf,
  sortTarget,
} from './DocumentFilterSql.adapter';

const type = ContentTypeRegistry.fromDefinitions([ARTICLE_DEFINITION]).resolve('article');

const db = new Kysely<Record<string, Record<string, unknown>>>({
  dialect: {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (kysely) => new PostgresIntrospector(kysely),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  },
});

function compile(path: string, op: Parameters<typeof filterExpression>[1]['op'], values: string[]) {
  const expression = filterExpression(queryColumnOf(type, path), {
    path,
    op,
    values,
    join: 'and',
  });
  return db.selectFrom('t').selectAll().where(expression).compile();
}

describe('queryColumnOf', () => {
  it('maps system fields and top-level scalar fields to their columns', () => {
    const orderBy = (path: string) =>
      db.selectFrom('t').selectAll().orderBy(queryColumnOf(type, path).expression).compile().sql;
    expect(orderBy('documentId')).toBe('select * from "t" order by "document_id"');
    expect(orderBy('updatedAt')).toBe('select * from "t" order by "updated_at"');
    expect(orderBy('priority')).toBe('select * from "t" order by "priority"');
    expect(queryColumnOf(type, 'documentId').kind).toBe('uuid');
    expect(queryColumnOf(type, 'updatedAt').kind).toBe('datetime');
    expect(queryColumnOf(type, 'releaseDate').kind).toBe('date');
  });

  it.each(['avatar', 'meta', 'reference', 'reference.name', 'nope', '__proto__', 'constructor'])(
    'refuses %s',
    (path) => {
      expect(() => queryColumnOf(type, path)).toThrow(DomainError);
    },
  );
});

describe('media fields', () => {
  const mediaType = ContentTypeRegistry.fromDefinitions([
    {
      slug: 'gallery',
      displayName: 'Gallery',
      kind: 'collection',
      draftAndPublish: false,
      fields: [{ name: 'cover', type: 'media' }],
    },
  ]).resolve('gallery');

  it('refuses a media field as a filter target', () => {
    expect(() => queryColumnOf(mediaType, 'cover')).toThrow(DomainError);
  });

  it('refuses a media field as a sort key', () => {
    expect(() => sortTarget(mediaType, { path: 'cover', direction: 'asc' })).toThrow(DomainError);
  });
});

describe('filterExpression', () => {
  it('binds every value as a parameter and quotes the column', () => {
    const query = compile('title', 'eq', ["x'; drop table t; --"]);
    expect(query.sql).toBe('select * from "t" where "title" = $1');
    expect(query.parameters).toEqual(["x'; drop table t; --"]);
  });

  it('builds in, ne, ordering and contains', () => {
    expect(compile('priority', 'in', ['1', '2']).sql).toContain('"priority" in ($1, $2)');
    expect(compile('priority', 'ne', ['1']).sql).toContain('"priority" is distinct from $1');
    expect(compile('priority', 'gte', ['1']).sql).toContain('"priority" >= $1');
    expect(compile('priority', 'lt', ['1']).sql).toContain('"priority" < $1');
  });

  it('escapes the LIKE wildcards of contains', () => {
    const query = compile('title', 'contains', ['50%_\\']);
    expect(query.sql).toContain('"title" ilike $1');
    expect(query.parameters).toEqual(['%50\\%\\_\\\\%']);
  });

  it('builds ncontains keeping NULL rows, with the wildcards escaped', () => {
    const query = compile('title', 'ncontains', ['50%']);
    expect(query.sql).toContain('("title" is null or "title" not ilike $1)');
    expect(query.parameters).toEqual(['%50\\%%']);
  });

  it('builds between as both bounds included and nbetween keeping NULL rows', () => {
    const between = compile('priority', 'between', ['1', '5']);
    expect(between.sql).toContain('("priority" >= $1 and "priority" <= $2)');
    expect(between.parameters).toEqual([1, 5]);
    expect(compile('priority', 'nbetween', ['1', '5']).sql).toContain(
      '("priority" is null or "priority" < $1 or "priority" > $2)',
    );
    expect(
      compile('updatedAt', 'between', ['2026-01-01T00:00:00Z', '2026-02-01T00:00:00Z']).sql,
    ).toContain('"updated_at" >= $1');
  });

  it('refuses the new operators on a kind that does not take them', () => {
    expect(() => compile('priority', 'ncontains', ['1'])).toThrow(DomainError);
    expect(() => compile('title', 'between', ['a', 'b'])).toThrow(DomainError);
    expect(() => compile('featured', 'nbetween', ['true', 'false'])).toThrow(DomainError);
  });

  it('refuses an operator the field kind does not support', () => {
    expect(() => compile('priority', 'contains', ['1'])).toThrow(DomainError);
    expect(() => compile('featured', 'gt', ['true'])).toThrow(DomainError);
    expect(() => compile('title', 'gt', ['a'])).toThrow(DomainError);
  });

  it('refuses a value of the wrong type', () => {
    expect(() => compile('priority', 'eq', ['abc'])).toThrow(DomainError);
    expect(() => compile('priority', 'in', ['1', 'x'])).toThrow(DomainError);
  });
});

describe('list-only keys (CE-19, CE-20)', () => {
  const table = type.root.plan.name;

  it('sorts id by the draft row id: own id on a draft row, the draft looked up on a published row', () => {
    const query = db
      .selectFrom('t')
      .selectAll()
      .orderBy(sortTarget(type, { path: 'id', direction: 'desc' }).expression)
      .compile();
    expect(query.sql).toContain(`case when "${table}"."published_at" is null then "${table}"."id"`);
    expect(query.sql).toContain(`o.document_id = "${table}"."document_id"`);
    expect(queryColumnOf(type, 'id').kind).toBe('integer');
  });

  it('filters id with the integer operators and binds the value', () => {
    const query = compile('id', 'gte', ['5']);
    expect(query.sql).toContain('>= $1');
    expect(query.parameters).toEqual([5]);
    expect(() => compile('id', 'contains', ['5'])).toThrow(DomainError);
    expect(() => compile('id', 'eq', ["5'; --"])).toThrow(DomainError);
  });

  it('orders publishState draft 0, modified 1, published 2 from the two versions', () => {
    const query = db
      .selectFrom('t')
      .selectAll()
      .orderBy(sortTarget(type, { path: 'publishState', direction: 'asc' }).expression)
      .compile();
    expect(query.sql).toContain('o.version =');
    expect(query.parameters).toEqual([]);
  });

  it('filters publishState by its names, as their position, with eq, ne and in only', () => {
    expect(compile('publishState', 'eq', ['modified']).parameters).toEqual([1]);
    expect(compile('publishState', 'in', ['draft', 'published']).parameters).toEqual([0, 2]);
    expect(compile('publishState', 'ne', ['published']).sql).toContain('is distinct from $1');
    expect(() => compile('publishState', 'eq', ['gone'])).toThrow(DomainError);
    expect(() => compile('publishState', 'eq', ['1'])).toThrow(DomainError);
    expect(() => compile('publishState', 'gt', ['draft'])).toThrow(DomainError);
  });
});

describe('filterGroupsExpression', () => {
  const clause = (path: string, value: string, join: 'and' | 'or') => ({
    path,
    op: 'eq' as const,
    values: [value],
    join,
  });
  const compileGroups = (clauses: Parameters<typeof filterGroupsExpression>[1]) => {
    const expression = filterGroupsExpression(type, clauses);
    return expression === null ? null : db.selectFrom('t').selectAll().where(expression).compile();
  };

  it('is null with no conditions', () => {
    expect(compileGroups([])).toBeNull();
  });

  it('ANDs a run of and-joined conditions in one group', () => {
    const query = compileGroups([clause('title', 'a', 'and'), clause('priority', '1', 'and')]);
    expect(query?.sql).toContain('(("title" = $1 and "priority" = $2))');
  });

  it('reads A AND B OR C as (A AND B) OR (C)', () => {
    const query = compileGroups([
      clause('title', 'a', 'and'),
      clause('priority', '1', 'and'),
      clause('title', 'c', 'or'),
    ]);
    expect(query?.sql).toContain('(("title" = $1 and "priority" = $2) or ("title" = $3))');
    expect(query?.parameters).toEqual(['a', 1, 'c']);
  });

  it('refuses a value of the wrong type in any group', () => {
    expect(() =>
      compileGroups([clause('title', 'a', 'and'), clause('priority', 'x', 'or')]),
    ).toThrow(DomainError);
  });
});

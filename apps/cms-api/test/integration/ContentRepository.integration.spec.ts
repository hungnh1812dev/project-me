import { randomUUID } from 'node:crypto';

import { Kysely, PostgresDialect, sql } from 'kysely';
import { Client, Pool } from 'pg';

import { KyselyContentRepository } from '../../src/modules/content-engine/adapters/KyselyContent.repository';
import { DEFAULT_CONTENT_PATHS } from '../../src/modules/content-engine/adapters/MigrationFiles.adapter';
import { runContentMigrations } from '../../src/modules/content-engine/adapters/MigrationRunner.adapter';
import type { ContentDatabase } from '../../src/modules/content-engine/adapters/TreeLoader.adapter';
import type {
  InsertTreeInput,
  LoadTreesQuery,
} from '../../src/modules/content-engine/application/ContentEngine.port';
import { createMigrationDb } from '../../src/modules/content-engine/cli/ContentEngineCli.setup';
import {
  DocumentNotFoundError,
  type ContentDocument,
} from '../../src/modules/content-engine/domain/ContentDocument.entity';
import { CONTENT_ERROR_CODES } from '../../src/modules/content-engine/domain/ContentEngine.constants';
import type { ComponentNode } from '../../src/modules/content-engine/domain/ContentTree.entity';
import {
  ContentTypeRegistry,
  UnknownContentTypeError,
} from '../../src/modules/content-engine/domain/ContentTypeRegistry.entity';
import type { ComponentInput } from '../../src/modules/content-engine/domain/TreeInput.rules';
import { loadRegistryFromDatabase } from '../fixtures/ContentRegistry.fixture';
import { inContentUnit } from '../fixtures/ContentUnit.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';

const SLUG = 'page-cv-a';
/** Reads run inside a transaction (the repository takes a unit); only data queries are counted. */
const TRANSACTION_CONTROL = /^(begin|commit|rollback)$/i;
/** page-cv-a: 1 root + 7 component tables (role is depth 2). */
const PAGE_CV_A_TABLE_COUNT = 8;

class RollbackSignal extends Error {}

function pageCvA(documentId: string, label: string): InsertTreeInput {
  return {
    documentId,
    publishedAt: null,
    values: {
      position: `Engineer ${label}`,
      isMain: true,
      name: `Company ${label}`,
    },
    components: {
      skills: [
        { values: { skill: 'TypeScript', level: 'expert' } },
        { values: { skill: 'SQL', level: 'advanced' } },
      ],
      experiences: [
        {
          values: { company: `Acme ${label}`, location: 'Hanoi' },
          components: {
            roles: [
              {
                values: {
                  position: 'Lead',
                  teamSize: 6,
                  techStacks: ['NestJS', 'Postgres'],
                },
              },
              { values: { position: 'Senior', period: '2020-2022' } },
            ],
          },
        },
        {
          values: { company: `Globex ${label}` },
          components: { roles: [{ values: { position: 'Junior' } }] },
        },
      ],
      projects: [{ values: { name: `Project ${label}`, teamSize: 4 } }],
    },
  };
}

/** The tree as a client sends it back: uids kept, values copied. */
function echo(node: ComponentNode): ComponentInput {
  return {
    componentUid: node.componentUid,
    values: node.values,
    components: Object.fromEntries(
      Object.entries(node.components).map(([name, items]) => [name, items.map(echo)]),
    ),
  };
}

function component(
  parent: Pick<ComponentNode, 'components'> | undefined,
  field: string,
  index: number,
): ComponentNode {
  const node = parent?.components[field]?.[index];
  if (node === undefined) throw new Error(`no ${field}[${index}]`);
  return node;
}

describe('KyselyContentRepository on page-cv-a (Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let db: Kysely<ContentDatabase>;
  let repository: KyselyContentRepository;
  let registry: ContentTypeRegistry;
  let queries: string[] = [];

  beforeAll(async () => {
    postgres = await startPostgres();
    const database = `t_${randomUUID().replace(/-/g, '')}`;
    const admin = new Client({ connectionString: postgres.getConnectionUri() });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${database}"`);
    await admin.end();
    const url = new URL(postgres.getConnectionUri());
    url.pathname = `/${database}`;

    const migrationDb = createMigrationDb(url.toString());
    try {
      await runContentMigrations(migrationDb, DEFAULT_CONTENT_PATHS.migrationsDir);
      registry = await loadRegistryFromDatabase(migrationDb);
    } finally {
      await migrationDb.destroy();
    }

    db = new Kysely<ContentDatabase>({
      dialect: new PostgresDialect({
        pool: new Pool({ connectionString: url.toString() }),
      }),
      log: (event) => {
        if (event.level === 'query' && !TRANSACTION_CONTROL.test(event.query.sql)) {
          queries.push(event.query.sql);
        }
      },
    });
    repository = new KyselyContentRepository(registry);
  });

  afterAll(async () => {
    await db?.destroy();
    await postgres?.stop();
  });

  beforeEach(() => {
    queries = [];
  });

  async function insert(input: InsertTreeInput): Promise<number> {
    return inContentUnit(db, (unit) => repository.insertTree(unit, SLUG, input));
  }

  function loadTrees(slug: string, query: LoadTreesQuery): Promise<ContentDocument[]> {
    return inContentUnit(db, (unit) => repository.loadTrees(unit, slug, query));
  }

  async function loadOne(
    documentId: string,
    status: 'draft' | 'published' = 'draft',
  ): Promise<ContentDocument | undefined> {
    const [document] = await loadTrees(SLUG, {
      status,
      documentIds: [documentId],
    });
    return document;
  }

  async function countRows(table: string, parentId: number): Promise<number> {
    const result = await sql<{ count: string }>`
      SELECT count(*) AS count FROM ${sql.table(`content.${table}`)}
      WHERE parent_id = ${parentId}`.execute(db);
    return Number(result.rows[0]?.count);
  }

  describe('registry', () => {
    it('resolves page-cv-a to its table plans', () => {
      const type = registry.resolve(SLUG);
      expect(type.tables).toHaveLength(PAGE_CV_A_TABLE_COUNT);
      expect(type.root.plan.name).toBe('page_cv_a');
      expect(registry.slugs()).toEqual([
        'common-text',
        'cv-common-text',
        'header',
        'module-auth',
        'module-consent',
        'module-footer',
        'module-not-found',
        'module-status',
        SLUG,
        'page-cv-b',
        'profile',
      ]);
    });

    it('rejects an unknown slug with a typed error before any SQL', async () => {
      expect(() => registry.resolve('page_cv_a')).toThrow(UnknownContentTypeError);
      await expect(loadTrees('nope; DROP TABLE x', { status: 'draft' })).rejects.toMatchObject({
        code: CONTENT_ERROR_CODES.CONTENT_TYPE_UNKNOWN,
      });
      expect(queries).toEqual([]);
    });
  });

  it('round-trips a 2-level tree with API names, order and raw values', async () => {
    const documentId = randomUUID();
    const id = await insert(pageCvA(documentId, 'A'));

    const document = await loadOne(documentId);
    expect(document).toMatchObject({
      id,
      documentId,
      version: 1,
      publishedAt: null,
      values: {
        position: 'Engineer A',
        isMain: true,
        name: 'Company A',
        summary: null,
      },
    });
    expect(document?.components.skills?.map((node) => node.values)).toEqual([
      { skill: 'TypeScript', level: 'expert' },
      { skill: 'SQL', level: 'advanced' },
    ]);
    const acme = component(document, 'experiences', 0);
    expect(acme.values).toEqual({ company: 'Acme A', location: 'Hanoi', period: null });
    expect(acme.components.roles?.map((node) => node.values)).toEqual([
      {
        position: 'Lead',
        period: null,
        projects: null,
        teamSize: 6,
        techStacks: ['NestJS', 'Postgres'],
        responsibilities: null,
      },
      expect.objectContaining({ position: 'Senior', period: '2020-2022' }),
    ]);
    expect(acme.components.roles?.map((node) => node.orderIndex)).toEqual([0, 1]);
    expect(component(document, 'experiences', 1).components.roles?.[0]?.values).toMatchObject({
      position: 'Junior',
    });
  });

  it('loads N roots with one query per level table, never per row', async () => {
    const full = [randomUUID(), randomUUID(), randomUUID()];
    for (const [index, documentId] of full.entries()) {
      await insert(pageCvA(documentId, String(index)));
    }
    const bare = randomUUID();
    await insert({ documentId: bare, publishedAt: null, values: {} });

    queries = [];
    const documents = await loadTrees(SLUG, {
      status: 'draft',
      documentIds: full,
    });
    expect(documents).toHaveLength(full.length);
    expect(documents.flatMap((document) => document.components.experiences ?? [])).toHaveLength(
      full.length * 2,
    );
    // 1 root query + 7 component tables, whatever N is.
    expect(queries).toHaveLength(PAGE_CV_A_TABLE_COUNT);
    expect(queries.slice(1).every((text) => /= any\(\$1::int\[\]\)/.test(text))).toBe(true);

    queries = [];
    await loadTrees(SLUG, {
      status: 'draft',
      documentIds: [bare],
    });
    // No experience rows, so the role table is not queried.
    expect(queries).toHaveLength(PAGE_CV_A_TABLE_COUNT - 1);

    queries = [];
    expect(
      await loadTrees(SLUG, {
        status: 'published',
        documentIds: full,
      }),
    ).toEqual([]);
    expect(queries).toHaveLength(1);
  });

  it('replaceTree keeps, updates, adds and removes components by uid', async () => {
    const documentId = randomUUID();
    await insert(pageCvA(documentId, 'R'));
    const before = await loadOne(documentId);
    const acme = component(before, 'experiences', 0);
    const globex = component(before, 'experiences', 1);
    const lead = component(acme, 'roles', 0);
    const typescript = component(before, 'skills', 0);

    await inContentUnit(db, (unit) =>
      repository.replaceTree(
        unit,
        SLUG,
        { documentId, status: 'draft' },
        {
          values: { summary: 'Updated summary' },
          components: {
            // Reordered + updated, SQL dropped, one new.
            skills: [
              { values: { skill: 'Go' } },
              { ...echo(typescript), values: { level: 'master' } },
            ],
            // Globex removed (its role cascades); Acme kept with roles edited.
            experiences: [
              {
                ...echo(acme),
                values: { location: 'Remote' },
                components: {
                  roles: [
                    { values: { position: 'Staff' } },
                    { ...echo(lead), values: { teamSize: 9 } },
                  ],
                },
              },
            ],
          },
        },
      ),
    );

    const after = await loadOne(documentId);
    expect(after?.values).toMatchObject({
      position: 'Engineer R',
      summary: 'Updated summary',
    });
    expect(after?.components.skills?.map((node) => node.values)).toEqual([
      { skill: 'Go', level: null },
      { skill: 'TypeScript', level: 'master' },
    ]);
    const keptSkill = component(after, 'skills', 1);
    expect(keptSkill).toMatchObject({
      id: typescript.id,
      componentUid: typescript.componentUid,
      orderIndex: 1,
    });
    expect(component(after, 'skills', 0).componentUid).not.toBe(typescript.componentUid);

    expect(after?.components.experiences).toHaveLength(1);
    const acmeAfter = component(after, 'experiences', 0);
    expect(acmeAfter).toMatchObject({
      id: acme.id,
      componentUid: acme.componentUid,
      values: { company: 'Acme R', location: 'Remote' },
    });
    expect(acmeAfter.components.roles?.map((node) => node.values)).toEqual([
      expect.objectContaining({ position: 'Staff' }),
      expect.objectContaining({
        position: 'Lead',
        teamSize: 9,
        techStacks: ['NestJS', 'Postgres'],
      }),
    ]);
    expect(acmeAfter.components.roles?.[1]).toMatchObject({
      id: lead.id,
      componentUid: lead.componentUid,
    });
    // Senior was not sent back; Globex's subtree cascaded away.
    expect(await countRows('page_cv_a__experience__role', acme.id)).toBe(2);
    expect(await countRows('page_cv_a__experience__role', globex.id)).toBe(0);
    // Component fields absent from the input are left untouched.
    expect(after?.components.projects).toEqual(before?.components.projects);
  });

  it('never touches rows of another root, even when sent their uids', async () => {
    const mine = randomUUID();
    const other = randomUUID();
    await insert(pageCvA(mine, 'M'));
    await insert(pageCvA(other, 'O'));
    const otherBefore = await loadOne(other);
    const otherAcme = component(otherBefore, 'experiences', 0);

    await expect(
      inContentUnit(db, (unit) =>
        repository.replaceTree(
          unit,
          SLUG,
          { documentId: mine, status: 'draft' },
          { components: { experiences: [echo(otherAcme)] } },
        ),
      ),
    ).rejects.toMatchObject({
      code: CONTENT_ERROR_CODES.TREE_UNKNOWN_UID,
      path: ['components', 'experiences', 0, 'componentUid'],
    });

    await inContentUnit(db, (unit) =>
      repository.replaceTree(
        unit,
        SLUG,
        { documentId: mine, status: 'draft' },
        { components: { experiences: [], skills: [] } },
      ),
    );
    const mineAfter = await loadOne(mine);
    expect(mineAfter?.components.experiences).toEqual([]);
    expect(mineAfter?.components.skills).toEqual([]);
    expect(await loadOne(other)).toEqual(otherBefore);
  });

  it('reads a published module-footer with its links in stored order', async () => {
    const documentId = randomUUID();
    const links = ['First', 'Second', 'Third'].map((label) => ({
      values: { label, url: `https://example.com/${label.toLowerCase()}` },
    }));
    await inContentUnit(db, (unit) =>
      repository.insertTree(unit, 'module-footer', {
        documentId,
        publishedAt: new Date('2026-01-01T00:00:00Z'),
        values: { description: 'About', linksTitle: 'Links', copyright: '(c) {year}' },
        components: { links },
      }),
    );

    const [footer] = await loadTrees('module-footer', {
      status: 'published',
      documentIds: [documentId],
    });
    expect(footer?.values).toMatchObject({ description: 'About', linksTitle: 'Links' });
    expect(footer?.components.links?.map((link) => link.values.label)).toEqual([
      'First',
      'Second',
      'Third',
    ]);
  });

  it('targets the draft row only, leaving the published row of the document', async () => {
    const documentId = randomUUID();
    await insert(pageCvA(documentId, 'D'));
    await insert({
      ...pageCvA(documentId, 'P'),
      publishedAt: new Date('2026-01-01T00:00:00Z'),
    });
    const published = await loadOne(documentId, 'published');

    await inContentUnit(db, (unit) =>
      repository.replaceTree(
        unit,
        SLUG,
        { documentId, status: 'draft' },
        { values: { name: 'Draft only' }, components: { experiences: [] } },
      ),
    );
    expect((await loadOne(documentId))?.values.name).toBe('Draft only');
    expect(await loadOne(documentId, 'published')).toEqual(published);
  });

  it('rolls back every write when the caller transaction fails', async () => {
    const documentId = randomUUID();
    await insert(pageCvA(documentId, 'T'));
    const before = await loadOne(documentId);
    const acme = component(before, 'experiences', 0);

    await expect(
      inContentUnit(db, async (unit) => {
        await repository.replaceTree(
          unit,
          SLUG,
          { documentId, status: 'draft' },
          {
            values: { name: 'Changed' },
            components: { experiences: [], skills: [] },
          },
        );
        throw new RollbackSignal('caller failed after replaceTree');
      }),
    ).rejects.toBeInstanceOf(RollbackSignal);
    expect(await loadOne(documentId)).toEqual(before);

    // A failure deep in the tree (after earlier tables were written) also rolls back.
    await expect(
      inContentUnit(db, (unit) =>
        repository.replaceTree(
          unit,
          SLUG,
          { documentId, status: 'draft' },
          {
            components: {
              skills: [],
              experiences: [
                {
                  ...echo(acme),
                  components: { roles: [{ componentUid: randomUUID() }] },
                },
              ],
            },
          },
        ),
      ),
    ).rejects.toMatchObject({ code: CONTENT_ERROR_CODES.TREE_UNKNOWN_UID });
    expect(await loadOne(documentId)).toEqual(before);

    const lost = randomUUID();
    await expect(
      inContentUnit(db, async (unit) => {
        await repository.insertTree(unit, SLUG, pageCvA(lost, 'L'));
        throw new RollbackSignal('caller failed after insertTree');
      }),
    ).rejects.toBeInstanceOf(RollbackSignal);
    expect(await loadOne(lost)).toBeUndefined();
  });

  it('reports a missing document and rejects malformed input before SQL', async () => {
    const ref = { documentId: randomUUID(), status: 'draft' as const };
    await expect(
      inContentUnit(db, (unit) => repository.replaceTree(unit, SLUG, ref, {})),
    ).rejects.toBeInstanceOf(DocumentNotFoundError);

    queries = [];
    await expect(
      inContentUnit(db, (unit) =>
        repository.insertTree(unit, SLUG, {
          documentId: randomUUID(),
          publishedAt: null,
          values: { position: 'x', 'position"; DROP TABLE x; --': 'y' },
        }),
      ),
    ).rejects.toMatchObject({ code: CONTENT_ERROR_CODES.TREE_INVALID });
    await expect(
      loadTrees(SLUG, {
        status: 'draft',
        documentIds: ['not-a-uuid'],
      }),
    ).rejects.toMatchObject({ code: CONTENT_ERROR_CODES.TREE_INVALID_UID });
    // Only the transaction's BEGIN/ROLLBACK reached the database.
    expect(queries.every((text) => /^(begin|rollback)$/i.test(text))).toBe(true);
  });
});

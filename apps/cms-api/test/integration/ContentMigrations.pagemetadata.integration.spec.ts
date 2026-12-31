import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Client } from 'pg';

import { DEFAULT_CONTENT_PATHS } from '../../src/modules/content-engine/adapters/MigrationFiles.adapter';
import { runContentMigrations } from '../../src/modules/content-engine/adapters/MigrationRunner.adapter';
import { createMigrationDb } from '../../src/modules/content-engine/cli/ContentEngineCli.setup';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';

const MIGRATION_FILE = '0043_page_metadata_json.sql';
const SNAPSHOT_FILE = 'snapshot.json';
const PAGE_TABLES = [
  'header',
  'page_status',
  'page_about_me',
  'page_projects',
  'page_project_personal',
  'page_project',
] as const;

interface Workspace {
  migrationsDir: string;
  databaseUrl: string;
}

interface MetadataRow {
  published_at: Date | null;
  metadata: unknown;
  hide_search_engine: boolean | null;
}

const OLD_FULL = {
  title: 'Home',
  description: 'About me',
  image: { url: '/media/a.png', alt: 'A picture' },
  openGraph: { title: 'Share title', description: 'Share text' },
  canonical: '/home',
  noindex: true,
};

describe('migration 0043 page_metadata_json moves the stored metadata (Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  const cleanup: string[] = [];

  beforeAll(async () => {
    postgres = await startPostgres();
  });

  afterAll(async () => {
    await Promise.all(cleanup.map((dir) => rm(dir, { recursive: true, force: true })));
    await postgres?.stop();
  });

  async function query<T extends object>(
    databaseUrl: string,
    text: string,
    values: unknown[] = [],
  ): Promise<T[]> {
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      return (await client.query<T>(text, values)).rows;
    } finally {
      await client.end();
    }
  }

  async function copyMigrations(ws: Workspace, isWanted: (name: string) => boolean) {
    const names = (await readdir(DEFAULT_CONTENT_PATHS.migrationsDir)).filter(isWanted);
    for (const name of names) {
      await copyFile(join(DEFAULT_CONTENT_PATHS.migrationsDir, name), join(ws.migrationsDir, name));
    }
  }

  async function migrate(ws: Workspace) {
    const db = createMigrationDb(ws.databaseUrl);
    try {
      return await runContentMigrations(db, ws.migrationsDir);
    } finally {
      await db.destroy();
    }
  }

  /** A database at the state before the migration; the final snapshot only syncs `_content_types`. */
  async function workspaceBeforeMigration(): Promise<Workspace> {
    const root = await mkdtemp(join(tmpdir(), 'abyss-page-metadata-'));
    cleanup.push(root);
    const migrationsDir = join(root, 'migrations');
    await mkdir(migrationsDir);
    const database = `t_${randomUUID().replace(/-/g, '')}`;
    await query(postgres.getConnectionUri(), `CREATE DATABASE "${database}"`);
    const url = new URL(postgres.getConnectionUri());
    url.pathname = `/${database}`;
    const ws = { migrationsDir, databaseUrl: url.toString() };
    await copyMigrations(
      ws,
      (name) => name === SNAPSHOT_FILE || (name.endsWith('.sql') && name < MIGRATION_FILE),
    );
    await migrate(ws);
    return ws;
  }

  async function insertRow(
    ws: Workspace,
    table: string,
    documentId: string,
    publishedAt: Date | null,
    metadata: unknown,
  ) {
    await query(
      ws.databaseUrl,
      `INSERT INTO content.${table} (document_id, published_at, version, locale, created_by, updated_by, metadata)
       VALUES ($1, $2, 1, 'en', 7, 8, $3::jsonb)`,
      [documentId, publishedAt, metadata === null ? null : JSON.stringify(metadata)],
    );
  }

  async function rowsOf(ws: Workspace, table: string, documentId: string): Promise<MetadataRow[]> {
    return query<MetadataRow>(
      ws.databaseUrl,
      `SELECT published_at, metadata, hide_search_engine FROM content.${table}
       WHERE document_id = $1 ORDER BY published_at NULLS FIRST`,
      [documentId],
    );
  }

  const PUBLISHED_AT = new Date('2026-01-01T00:00:00Z');

  it.each(PAGE_TABLES)(
    'rewrites every old-shape value of %s, draft and published',
    async (table) => {
      const ws = await workspaceBeforeMigration();
      const full = randomUUID();
      const imageOnly = randomUUID();
      const noindexOnly = randomUUID();
      const onlyOpenGraph = randomUUID();
      const nullValue = randomUUID();
      const indexed = randomUUID();
      for (const publishedAt of [null, PUBLISHED_AT]) {
        await insertRow(ws, table, full, publishedAt, OLD_FULL);
        await insertRow(ws, table, imageOnly, publishedAt, { image: { url: '/media/b.png' } });
        await insertRow(ws, table, noindexOnly, publishedAt, { noindex: true });
        await insertRow(ws, table, onlyOpenGraph, publishedAt, { openGraph: { title: 'T' } });
        await insertRow(ws, table, nullValue, publishedAt, null);
        await insertRow(ws, table, indexed, publishedAt, { title: 'Kept', noindex: false });
      }

      await copyMigrations(ws, (name) => name === MIGRATION_FILE);
      expect((await migrate(ws)).applied).toEqual([MIGRATION_FILE]);

      const expectBoth = async (documentId: string, metadata: unknown, hide: boolean) => {
        const rows = await rowsOf(ws, table, documentId);
        expect(rows).toHaveLength(2);
        for (const row of rows) {
          expect(row.metadata).toEqual(metadata);
          expect(row.hide_search_engine).toBe(hide);
        }
      };
      await expectBoth(
        full,
        {
          title: 'Home',
          description: 'About me',
          openGraph: {
            title: 'Share title',
            description: 'Share text',
            images: [{ url: '/media/a.png', alt: 'A picture' }],
          },
          alternates: { canonical: '/home' },
        },
        true,
      );
      await expectBoth(imageOnly, { openGraph: { images: [{ url: '/media/b.png' }] } }, false);
      await expectBoth(noindexOnly, null, true);
      await expectBoth(onlyOpenGraph, { openGraph: { title: 'T' } }, false);
      await expectBoth(nullValue, null, false);
      await expectBoth(indexed, { title: 'Kept' }, false);
    },
  );

  it('migrates an empty database', async () => {
    const ws = await workspaceBeforeMigration();
    await copyMigrations(ws, (name) => name === MIGRATION_FILE);
    expect((await migrate(ws)).applied).toEqual([MIGRATION_FILE]);
    for (const table of PAGE_TABLES) {
      const [row] = await query<{ total: string }>(
        ws.databaseUrl,
        `SELECT count(*) AS total FROM content.${table}`,
      );
      expect(row!.total).toBe('0');
    }
  });
});

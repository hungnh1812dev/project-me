import { readdir } from 'node:fs/promises';

import {
  DEFAULT_CONTENT_PATHS,
  loadDefinitions,
} from '../../src/modules/content-engine/adapters/MigrationFiles.adapter';
import { runContentMigrations } from '../../src/modules/content-engine/adapters/MigrationRunner.adapter';
import { createMigrationDb } from '../../src/modules/content-engine/cli/ContentEngineCli.setup';
import { loadRegistryFromDatabase } from '../fixtures/ContentRegistry.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';

const SQL_FILE = /\.sql$/;

/** Walks the schema folder as it is now, whatever types the owner keeps in it. */
describe('the content folder of the repository (Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;

  beforeAll(async () => {
    postgres = await startPostgres();
  });

  afterAll(async () => {
    await postgres?.stop();
  });

  it('applies every migration to an empty database and gives one table tree per type', async () => {
    const definitions = await loadDefinitions(DEFAULT_CONTENT_PATHS.schemasDir);
    const files = await readdir(DEFAULT_CONTENT_PATHS.migrationsDir);
    const db = createMigrationDb(postgres.getConnectionUri());
    try {
      const { applied } = await runContentMigrations(db, DEFAULT_CONTENT_PATHS.migrationsDir);
      expect(applied).toEqual(files.filter((file) => SQL_FILE.test(file)).sort());

      const registry = await loadRegistryFromDatabase(db);
      expect(registry.slugs()).toEqual(definitions.map(({ slug }) => slug).sort());
      const found = await db.introspection.getTables();
      const tables = found.filter(({ schema }) => schema === 'content').map(({ name }) => name);
      for (const slug of registry.slugs()) {
        const planned = registry.resolve(slug).tables.map(({ name }) => name);
        expect(tables).toEqual(expect.arrayContaining(planned));
      }
    } finally {
      await db.destroy();
    }
  });
});

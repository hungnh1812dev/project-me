import { join } from 'node:path';

import type { Kysely } from 'kysely';

import type { ContentMetaDatabase } from '../../src/modules/content-engine/adapters/MigrationRunner.adapter';
import { PgContentTypeRepository } from '../../src/modules/content-engine/adapters/PgContentType.repository';
import { ContentTypeRegistry } from '../../src/modules/content-engine/domain/ContentTypeRegistry.entity';

const FROZEN_CONTENT_DIR = join(__dirname, 'content');

/**
 * A frozen copy of the schema folder, for tests that need a certain content type. The owner changes
 * `content/` freely, so no test but the walking and migration history ones reads it. The copy changes
 * only when a test needs another definition.
 */
export const FROZEN_CONTENT_PATHS = {
  schemasDir: join(FROZEN_CONTENT_DIR, 'schemas'),
  migrationsDir: join(FROZEN_CONTENT_DIR, 'migrations'),
} as const;

/** The file of `slug` in the frozen copy. */
export const frozenSchemaFile = (slug: string): string =>
  join(FROZEN_CONTENT_PATHS.schemasDir, slug, 'schema.json');

/** The registry `content:migrate` left in a database, read the way the app reads it. */
export async function loadRegistryFromDatabase(
  migrationDb: Kysely<ContentMetaDatabase>,
): Promise<ContentTypeRegistry> {
  const stored = await new PgContentTypeRepository(migrationDb).loadDefinitions();
  if (stored.status !== 'loaded') {
    throw new Error('content:migrate has not run on this database');
  }
  return ContentTypeRegistry.fromDefinitions(stored.definitions);
}

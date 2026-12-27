import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { z } from 'zod';

import { ContentEngineError } from '../domain/ContentDocument.entity';
import {
  CHANGE_TARGET_PATTERN,
  COMPONENT_FIELD_TYPE,
  HASH_ALGORITHM,
  SNAPSHOT_FORMAT_VERSION,
  SQL_IDENTIFIER_PATTERN,
} from '../domain/ContentEngine.constants';
import type { ContentTypeDefinition } from '../domain/DefinitionSchema.rules';
import { formatDefinitionPath, validateDefinitions } from '../domain/DefinitionValidator.rules';
import type { KeptTarget } from '../domain/KeptTargets.rules';
import {
  emptySnapshot,
  hashDefinition,
  type DefinitionSnapshot,
} from '../domain/SqlGenerator.rules';
import {
  MIGRATION_FILE_PATTERN,
  MIGRATION_SNAPSHOT_FILE,
  SCHEMA_FILE_NAME,
} from './ContentDatabase.adapter';

/** File-system side of the content engine CLIs (schemas in, migrations out). */

export interface MigrationFile {
  name: string;
  sequence: number;
  sql: string;
  checksum: string;
}

const UTF8 = 'utf8';

/**
 * `apps/cms-api/content`, resolved from this file. `src/` and `dist/` sit at
 * the same depth, so the path works for ts-jest and for the built CLI.
 */
export const DEFAULT_CONTENT_DIR = resolve(__dirname, '..', '..', '..', '..', 'content');

export const DEFAULT_CONTENT_PATHS = {
  schemasDir: join(DEFAULT_CONTENT_DIR, 'schemas'),
  migrationsDir: join(DEFAULT_CONTENT_DIR, 'migrations'),
} as const;

/** No `instanceof Error`: fs errors can come from another realm (e.g. Jest). */
function isMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

export function checksumOf(text: string): string {
  return createHash(HASH_ALGORITHM).update(text).digest('hex');
}

/** `<schemasDir>/<slug>/schema.json`, the one file of a content type. */
export function schemaFilePath(schemasDir: string, slug: string): string {
  return join(schemasDir, slug, SCHEMA_FILE_NAME);
}

function schemaFileLabel(folder: string): string {
  return `${folder}/${SCHEMA_FILE_NAME}`;
}

async function listSchemaFolders(schemasDir: string): Promise<string[]> {
  const entries = (await readdir(schemasDir, { withFileTypes: true })).filter(
    (entry) => !entry.name.startsWith('.'),
  );
  const strayFile = entries.find((entry) => !entry.isDirectory() && entry.name.endsWith('.json'));
  if (strayFile !== undefined) {
    throw new ContentEngineError(
      `${strayFile.name}: a schema belongs in <slug>/${SCHEMA_FILE_NAME}, not directly in the schema folder`,
    );
  }
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

async function readSchemaFile(schemasDir: string, folder: string): Promise<unknown> {
  const label = schemaFileLabel(folder);
  let text: string;
  try {
    text = await readFile(schemaFilePath(schemasDir, folder), UTF8);
  } catch (error) {
    if (isMissing(error)) throw new ContentEngineError(`${label}: file is missing`);
    throw error;
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new ContentEngineError(`${label}: not valid JSON`);
  }
}

/**
 * Reads and validates `<folder>/schema.json` of every sub-folder of
 * `schemasDir`, sorted by folder name. Errors name the file and the JSON path.
 */
export async function loadDefinitions(schemasDir: string): Promise<ContentTypeDefinition[]> {
  const folders = await listSchemaFolders(schemasDir);

  const inputs: unknown[] = [];
  for (const folder of folders) {
    inputs.push(await readSchemaFile(schemasDir, folder));
  }

  const validation = validateDefinitions(inputs);
  if (!validation.ok) {
    const lines = validation.errors.map((error) => {
      const [index, ...path] = error.path;
      const folder = typeof index === 'number' ? folders[index] : undefined;
      const label = folder === undefined ? '?' : schemaFileLabel(folder);
      return `${label} ${formatDefinitionPath(path)} [${error.rule}] ${error.message}`;
    });
    throw new ContentEngineError(`Invalid content type definitions:\n- ${lines.join('\n- ')}`);
  }

  const definitions = validation.definitions.map((entry) => entry.definition);
  definitions.forEach((definition, index) => {
    const folder = folders[index];
    if (folder !== definition.slug) {
      throw new ContentEngineError(
        `${schemaFileLabel(folder ?? '?')}: slug "${definition.slug}" must live in ${schemaFileLabel(definition.slug)}`,
      );
    }
  });
  return definitions;
}

/** Ordered migrations in `migrationsDir` (missing dir = none). */
export async function listMigrations(migrationsDir: string): Promise<MigrationFile[]> {
  let entries: string[];
  try {
    entries = await readdir(migrationsDir);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }

  const migrations: MigrationFile[] = [];
  for (const name of entries) {
    const match = MIGRATION_FILE_PATTERN.exec(name);
    if (match === null) continue;
    const sql = await readFile(join(migrationsDir, name), UTF8);
    migrations.push({
      name,
      sequence: Number(match[1]),
      sql,
      checksum: checksumOf(sql),
    });
  }
  migrations.sort((a, b) => a.sequence - b.sequence);

  for (let index = 1; index < migrations.length; index += 1) {
    const current = migrations[index];
    const previous = migrations[index - 1];
    if (current && previous && current.sequence === previous.sequence) {
      throw new ContentEngineError(
        `Two migrations share sequence ${current.sequence}: ${previous.name}, ${current.name}`,
      );
    }
  }
  return migrations;
}

interface LooseField {
  type?: unknown;
  name?: unknown;
  component?: unknown;
  fields?: unknown;
}

/**
 * Snapshots written before `component` existed name each component table from
 * the field `name`; giving the field `component = name` reproduces them
 * (ADR 0019 decision 10). Source schemas never get this fallback.
 */
function withSnapshotComponents(definition: unknown): unknown {
  if (typeof definition !== 'object' || definition === null) return definition;
  const loose = definition as { fields?: unknown };
  return { ...loose, fields: upgradeFields(loose.fields) };
}

function upgradeFields(fields: unknown): unknown {
  if (!Array.isArray(fields)) return fields;
  return fields.map((field: LooseField) => {
    if (typeof field !== 'object' || field === null || field.type !== COMPONENT_FIELD_TYPE) {
      return field;
    }
    return {
      ...field,
      component: field.component ?? field.name,
      fields: upgradeFields(field.fields),
    };
  });
}

const targetSchema = z.string().regex(CHANGE_TARGET_PATTERN);
const tableTargetSchema = targetSchema.refine((target) => !target.includes('.'));

const keptEntrySchema = z.strictObject({
  target: targetSchema,
  parent: tableTargetSchema.optional(),
});

const snapshotSchema = z.strictObject({
  formatVersion: z.literal(SNAPSHOT_FORMAT_VERSION),
  contentTypes: z.record(
    z.string(),
    z.strictObject({
      hash: z.string(),
      definition: z.unknown(),
      indexes: z.array(z.string().regex(SQL_IDENTIFIER_PATTERN)).optional(),
    }),
  ),
  kept: z.array(keptEntrySchema).optional(),
});

/**
 * `parent` only on a table entry (the table its `parent_id` points to), no
 * repeats, and no column of a kept table (CM-16).
 */
function isValidKept(kept: readonly KeptTarget[]): boolean {
  const targets = kept.map(({ target }) => target);
  const keptTables = new Set(targets.filter((target) => !target.includes('.')));
  return (
    new Set(targets).size === targets.length &&
    kept.every(
      ({ target, parent }) => parent === undefined || (!target.includes('.') && parent !== target),
    ) &&
    targets.every((target) => !target.includes('.') || !keptTables.has(target.split('.')[0] ?? ''))
  );
}

/**
 * Reads `snapshot.json` and re-validates every definition in it, so a
 * hand-edited snapshot can never inject an unchecked name into DDL.
 */
export async function readSnapshot(migrationsDir: string): Promise<DefinitionSnapshot> {
  let text: string;
  try {
    text = await readFile(join(migrationsDir, MIGRATION_SNAPSHOT_FILE), UTF8);
  } catch (error) {
    if (isMissing(error)) return emptySnapshot();
    throw error;
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ContentEngineError(`${MIGRATION_SNAPSHOT_FILE}: not valid JSON`);
  }
  const parsed = snapshotSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ContentEngineError(`${MIGRATION_SNAPSHOT_FILE}: invalid format`);
  }
  const slugs = Object.keys(parsed.data.contentTypes);
  const validation = validateDefinitions(
    slugs.map((slug) => withSnapshotComponents(parsed.data.contentTypes[slug]?.definition)),
  );
  if (!validation.ok) {
    throw new ContentEngineError(`${MIGRATION_SNAPSHOT_FILE}: contains an invalid definition`);
  }

  const kept = (parsed.data.kept ?? []).map(({ target, parent }) =>
    parent === undefined ? { target } : { target, parent },
  );
  if (!isValidKept(kept)) {
    throw new ContentEngineError(`${MIGRATION_SNAPSHOT_FILE}: invalid format`);
  }

  const snapshot = emptySnapshot();
  if (kept.length > 0) snapshot.kept = [...kept].sort(byKeptTarget);
  validation.definitions.forEach(({ definition }, index) => {
    const key = slugs[index];
    const stored = key === undefined ? undefined : parsed.data.contentTypes[key];
    // The stored hash covers the definition as written, before the `component` fallback.
    const writtenHash = hashDefinition(stored?.definition as ContentTypeDefinition);
    if (key !== definition.slug || stored?.hash !== writtenHash) {
      throw new ContentEngineError(
        `${MIGRATION_SNAPSHOT_FILE}: entry "${key}" does not match its definition`,
      );
    }
    snapshot.contentTypes[key] = {
      hash: hashDefinition(definition),
      definition,
      ...(stored?.indexes === undefined ? {} : { indexes: stored.indexes }),
    };
  });
  return snapshot;
}

function byKeptTarget(a: KeptTarget, b: KeptTarget): number {
  return a.target < b.target ? -1 : a.target > b.target ? 1 : 0;
}

/** `kept` is written only when not empty, sorted by target, so a snapshot that keeps nothing is unchanged. */
function snapshotToWrite(snapshot: DefinitionSnapshot): DefinitionSnapshot {
  const { kept, ...rest } = snapshot;
  return kept === undefined || kept.length === 0
    ? rest
    : { ...rest, kept: [...kept].sort(byKeptTarget) };
}

/** `file` is null for a change of definition metadata only: the snapshot alone is written (CM-17). */
export async function writeMigration(
  migrationsDir: string,
  file: { name: string; sql: string } | null,
  snapshot: DefinitionSnapshot,
): Promise<void> {
  await mkdir(migrationsDir, { recursive: true });
  if (file !== null) {
    await writeFile(join(migrationsDir, file.name), file.sql, { encoding: UTF8, flag: 'wx' });
  }
  await writeFile(
    join(migrationsDir, MIGRATION_SNAPSHOT_FILE),
    `${JSON.stringify(snapshotToWrite(snapshot), null, 2)}\n`,
    UTF8,
  );
}

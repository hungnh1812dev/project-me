import type { Stats } from 'node:fs';
import { lstat, mkdir, readdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';

import {
  ContentFolderError,
  ContentFolderExistsError,
  ContentFolderStrayFileError,
  type ContentFolder,
  type ContentFolderChange,
  type ContentFolderState,
} from '../application/ContentEngine.port';
import { ContentEngineError } from '../domain/ContentDocument.entity';
import { SLUG_PATTERN } from '../domain/ContentEngine.constants';
import {
  MIGRATION_FILE_PATTERN,
  MIGRATION_SNAPSHOT_FILE,
  SCHEMA_FILE_NAME,
} from './ContentDatabase.adapter';
import {
  DEFAULT_CONTENT_DIR,
  listMigrations,
  loadDefinitions,
  readSnapshot,
} from './MigrationFiles.adapter';

const UTF8 = 'utf8';
const FILE_EXISTS_CODE = 'EEXIST';
const FILE_MISSING_CODE = 'ENOENT';

type Undo = () => Promise<void>;

/** No `instanceof Error`: fs errors can come from another realm (e.g. Jest). */
function hasCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

/** `lstat`, so a symbolic link is reported as one and never followed; `null` when missing. */
async function lstatOrNull(path: string): Promise<Stats | null> {
  try {
    return await lstat(path);
  } catch (error) {
    if (hasCode(error, FILE_MISSING_CODE)) return null;
    throw error;
  }
}

/** `target` lies strictly inside `parent`, after resolving both. */
function isInside(parent: string, target: string): boolean {
  return resolve(target).startsWith(`${resolve(parent)}${sep}`);
}

/**
 * The content folder of one checkout (`apps/cms-api/content`). Paths come from
 * a slug that passes `SLUG_PATTERN`, from the migration file pattern, or from
 * fixed names; each is checked to lie inside its folder before it is used.
 */
export class FsContentFolder implements ContentFolder {
  private readonly schemasDir: string;
  private readonly migrationsDir: string;

  constructor(private readonly contentDir: string = DEFAULT_CONTENT_DIR) {
    this.schemasDir = join(contentDir, 'schemas');
    this.migrationsDir = join(contentDir, 'migrations');
  }

  async read(): Promise<ContentFolderState> {
    try {
      const definitions = await loadDefinitions(this.schemasDir);
      const snapshot = await readSnapshot(this.migrationsDir);
      const migrations = await listMigrations(this.migrationsDir);
      return {
        status: 'loaded',
        definitions,
        snapshot,
        lastSequence: migrations.at(-1)?.sequence ?? 0,
      };
    } catch (error) {
      if (error instanceof ContentEngineError) return { status: 'unloadable' };
      throw new ContentFolderError();
    }
  }

  async listTypeFolders(): Promise<string[]> {
    try {
      const entries = await readdir(this.schemasDir, { withFileTypes: true });
      const slugs = entries
        .filter((entry) => entry.isDirectory() && SLUG_PATTERN.test(entry.name))
        .map((entry) => entry.name)
        .sort();
      const listed: string[] = [];
      for (const slug of slugs) {
        if (await this.hasRegularSchemaFile(slug)) listed.push(slug);
      }
      return listed;
    } catch (error) {
      if (hasCode(error, FILE_MISSING_CODE)) return [];
      throw new ContentFolderError();
    }
  }

  async readSchemaFile(slug: string): Promise<string | null> {
    const typeDir = this.typeDirOf(slug);
    try {
      const folderStats = await lstatOrNull(typeDir);
      if (folderStats === null || !folderStats.isDirectory()) return null;
      const filePath = join(typeDir, SCHEMA_FILE_NAME);
      const fileStats = await lstatOrNull(filePath);
      if (fileStats === null || !fileStats.isFile()) return null;
      return await readFile(filePath, UTF8);
    } catch {
      throw new ContentFolderError();
    }
  }

  private async hasRegularSchemaFile(slug: string): Promise<boolean> {
    const stats = await lstatOrNull(join(this.typeDirOf(slug), SCHEMA_FILE_NAME));
    return stats?.isFile() ?? false;
  }

  async write(change: ContentFolderChange): Promise<string[]> {
    const typeDir = this.typeDirOf(change.slug);
    const targets = this.targetsOf(change, typeDir);
    await this.refuseSymbolicLinks(change, typeDir, targets);
    const undos: Undo[] = [];
    try {
      if (change.schemaText === null) {
        await this.removeType(typeDir, targets.schema, undos);
      } else {
        await this.prepareTypeFolder(change.mode, typeDir, undos);
        await this.replaceFile(targets.schema, change.schemaText, undos);
      }
      if (change.migration !== null) {
        await this.createFile(targets.migration, change.migration.sql, undos);
      }
      if (change.snapshot !== null) {
        const text = `${JSON.stringify(change.snapshot, null, 2)}\n`;
        await this.replaceFile(targets.snapshot, text, undos);
      }
      for (const file of targets.derived) {
        await this.replaceFile(file.path, file.text, undos);
      }
    } catch (error) {
      await rollBack(undos);
      if (error instanceof ContentFolderExistsError) throw error;
      if (error instanceof ContentFolderStrayFileError) throw error;
      throw new ContentFolderError();
    }
    return this.writtenPaths(targets, change);
  }

  private typeDirOf(slug: string): string {
    const typeDir = join(this.schemasDir, slug);
    if (!SLUG_PATTERN.test(slug) || !isInside(this.schemasDir, typeDir)) {
      throw new ContentFolderError();
    }
    return typeDir;
  }

  private targetsOf(change: ContentFolderChange, typeDir: string) {
    const { migration } = change;
    if (migration !== null && !MIGRATION_FILE_PATTERN.test(migration.fileName)) {
      throw new ContentFolderError();
    }
    return {
      schema: join(typeDir, SCHEMA_FILE_NAME),
      migration: join(this.migrationsDir, migration?.fileName ?? ''),
      snapshot: join(this.migrationsDir, MIGRATION_SNAPSHOT_FILE),
      derived: change.derivedFiles.map((file) => {
        const path = join(this.contentDir, file.fileName);
        if (!isInside(this.contentDir, path)) throw new ContentFolderError();
        return { path, text: file.text };
      }),
    };
  }

  /**
   * Refuses the save when a folder or file it would write, or a folder of
   * `content/` above it, is a symbolic link (`lstat`: no link is followed).
   */
  private async refuseSymbolicLinks(
    change: ContentFolderChange,
    typeDir: string,
    targets: ReturnType<FsContentFolder['targetsOf']>,
  ): Promise<void> {
    const paths = [this.schemasDir, this.migrationsDir, typeDir, targets.schema];
    if (change.migration !== null) paths.push(targets.migration);
    if (change.snapshot !== null) paths.push(targets.snapshot);
    for (const { path } of targets.derived) {
      paths.push(path);
      if (dirname(path) !== this.contentDir) paths.push(dirname(path));
    }
    for (const path of paths) {
      try {
        if ((await lstat(path)).isSymbolicLink()) throw new ContentFolderError();
      } catch (error) {
        if (error instanceof ContentFolderError) throw error;
        if (!hasCode(error, FILE_MISSING_CODE)) throw new ContentFolderError();
      }
    }
  }

  /** `create`: a non-recursive `mkdir` that fails when the folder exists, so two writers cannot both win. */
  private async prepareTypeFolder(
    mode: ContentFolderChange['mode'],
    typeDir: string,
    undos: Undo[],
  ): Promise<void> {
    if (mode !== 'create') return;
    try {
      await mkdir(typeDir);
    } catch (error) {
      if (hasCode(error, FILE_EXISTS_CODE)) throw new ContentFolderExistsError();
      throw error;
    }
    undos.push(() => rm(typeDir, { recursive: true, force: true }));
  }

  /** Removes `schema.json`, then the folder without recursion, so a file added meanwhile is never deleted. */
  private async removeType(typeDir: string, schemaPath: string, undos: Undo[]): Promise<void> {
    const entries = await readdir(typeDir);
    if (entries.some((name) => name !== SCHEMA_FILE_NAME)) throw new ContentFolderStrayFileError();
    const before = await readFile(schemaPath, UTF8);
    undos.push(() => writeFile(schemaPath, before, UTF8));
    await rm(schemaPath);
    await rmdir(typeDir);
    undos.push(async () => void (await mkdir(typeDir)));
  }

  /** Writes a file that may exist, keeping its old content (or its absence) for the rollback. */
  private async replaceFile(path: string, text: string, undos: Undo[]): Promise<void> {
    let before: string | null = null;
    try {
      before = await readFile(path, UTF8);
    } catch (error) {
      if (!hasCode(error, FILE_MISSING_CODE)) throw error;
    }
    undos.push(() => (before === null ? rm(path, { force: true }) : writeFile(path, before, UTF8)));
    await writeFile(path, text, UTF8);
  }

  /** Writes a file that must not exist (the exclusive flag). */
  private async createFile(path: string, text: string, undos: Undo[]): Promise<void> {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text, { encoding: UTF8, flag: 'wx' });
    undos.push(() => rm(path, { force: true }));
  }

  private writtenPaths(
    targets: ReturnType<FsContentFolder['targetsOf']>,
    change: ContentFolderChange,
  ): string[] {
    const appRoot = dirname(this.contentDir);
    const paths = [targets.schema];
    if (change.migration !== null) paths.push(targets.migration);
    if (change.snapshot !== null) paths.push(targets.snapshot);
    paths.push(...targets.derived.map((file) => file.path));
    return paths.map((path) => relative(appRoot, path).split(sep).join('/'));
  }
}

/** Best effort, newest first: one failed undo must not stop the others. */
async function rollBack(undos: readonly Undo[]): Promise<void> {
  for (const undo of [...undos].reverse()) {
    try {
      await undo();
    } catch {
      // The save is already failing; the caller gets the generic error.
    }
  }
}

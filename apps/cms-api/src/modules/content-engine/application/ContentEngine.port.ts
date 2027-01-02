import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';
import {
  ContentEngineError,
  type ContentDocument,
  type ContentStatus,
  type DocumentRef,
} from '../domain/ContentDocument.entity';
import type { ContentTypeDefinition } from '../domain/DefinitionSchema.rules';
import type { DefinitionSnapshot } from '../domain/SqlGenerator.rules';
import type { TreeInput } from '../domain/TreeInput.rules';

export interface InsertTreeInput extends TreeInput {
  documentId: string;
  /** null = the draft row; a timestamp = the published row (publish clones into it). */
  publishedAt: Date | null;
  locale?: string | null | undefined;
  createdBy?: number | null | undefined;
  /** Default now; publishing passes the draft's, so the published row keeps the age of its document. */
  createdAt?: Date | undefined;
}

export interface ReplaceTreeInput extends TreeInput {
  updatedBy?: number | null | undefined;
  /** A component `componentUid` with no stored item is inserted under that uid instead of a 400. */
  restoreComponentUids?: boolean | undefined;
}

export interface LoadTreesQuery {
  status: ContentStatus;
  /** Limit to these documents; omit to load every root with this status. */
  documentIds?: readonly string[] | undefined;
}

/**
 * Reads and writes content documents (root row + component tree, depth ≤ 3)
 * of registered content types. Every method runs in the caller's unit of
 * work, so a failure rolls back the whole document together with whatever
 * else the caller did (OCC, publish).
 */
export interface ContentRepository {
  /** Inserts a root row and its whole tree. Returns the root id. */
  insertTree(unit: UnitOfWork, slug: string, input: InsertTreeInput): Promise<number>;

  /** Inserts many documents at once. Returns the root ids in input order. */
  insertTrees(
    unit: UnitOfWork,
    slug: string,
    inputs: readonly InsertTreeInput[],
  ): Promise<number[]>;

  /** Loads roots with their trees, ordered by id. */
  loadTrees(unit: UnitOfWork, slug: string, query: LoadTreesQuery): Promise<ContentDocument[]>;

  /**
   * Replaces the content of one root row in place and locks it for the rest
   * of the unit. Version/OCC is the caller's job. Returns the root id.
   * @throws DocumentNotFoundError when the row vanished before it was locked.
   */
  replaceTree(
    unit: UnitOfWork,
    slug: string,
    ref: DocumentRef,
    input: ReplaceTreeInput,
  ): Promise<number>;
}

/** DI token of the `ContentTypeRepository` binding. */
export const CONTENT_TYPE_REPOSITORY = Symbol('CONTENT_TYPE_REPOSITORY');

/** What `content:migrate` left in storage: the definitions, or nothing because it never ran. */
export type StoredContentTypes =
  { status: 'loaded'; definitions: readonly unknown[] } | { status: 'not-migrated' };

/**
 * Reads the content type definitions `content:migrate` stored. Definitions
 * are returned unvalidated: the registry validates them, so a hand-edited
 * row cannot inject a SQL name.
 */
export interface ContentTypeRepository {
  loadDefinitions(): Promise<StoredContentTypes>;
}

/** DI token of the `ContentFolder` binding. */
export const CONTENT_FOLDER = Symbol('CONTENT_FOLDER');

/** A file generated from the whole set of definitions; the caller owns what it holds. */
export interface DerivedContentFile {
  /** Path relative to the content folder, e.g. `schema.graphql`. */
  fileName: string;
  render(definitions: readonly ContentTypeDefinition[]): string;
}

/** What the content folder holds now; `unloadable` when a schema file or the snapshot is invalid. */
export type ContentFolderState =
  | {
      status: 'loaded';
      definitions: readonly ContentTypeDefinition[];
      snapshot: DefinitionSnapshot;
      /** Highest migration sequence in the folder, committed or not; 0 when none. */
      lastSequence: number;
    }
  | { status: 'unloadable' };

/** Everything one save writes. File content is final text; nothing here is a path from a request. */
export interface ContentFolderChange {
  /** `delete` removes the type's `schema.json` and its folder. */
  mode: 'create' | 'update' | 'delete';
  slug: string;
  /** null in `delete` mode only. */
  schemaText: string | null;
  /** null when the plan holds no SQL statement (CM-17). */
  migration: { fileName: string; sql: string } | null;
  /** null when the plan holds no change: the snapshot is then left as it is. */
  snapshot: DefinitionSnapshot | null;
  derivedFiles: readonly { fileName: string; text: string }[];
}

/** Thrown by `write` in `create` mode when the type folder already exists (also when two writers race). */
export class ContentFolderExistsError extends ContentEngineError {
  constructor() {
    super('The content type folder already exists.');
    this.name = 'ContentFolderExistsError';
  }
}

/** Thrown by `write` in `delete` mode when the type folder holds anything but its `schema.json`. */
export class ContentFolderStrayFileError extends ContentEngineError {
  constructor() {
    super('The content type folder holds other files.');
    this.name = 'ContentFolderStrayFileError';
  }
}

/** A read or write of the folder failed; carries no file-system path or message. */
export class ContentFolderError extends ContentEngineError {
  constructor() {
    super('The content folder could not be read or written.');
    this.name = 'ContentFolderError';
  }
}

/** The schema folder, the migrations and the derived files of one cms-api checkout. */
export interface ContentFolder {
  read(): Promise<ContentFolderState>;
  /**
   * Writes the change all or nothing: on any failure every file it touched
   * returns to its content, a created folder is removed and a deleted one is back.
   * @returns the written paths relative to `apps/cms-api`.
   * @throws ContentFolderExistsError, ContentFolderStrayFileError, ContentFolderError.
   */
  write(change: ContentFolderChange): Promise<string[]>;
  /**
   * The slugs of the type folders that hold a regular `schema.json`, in slug
   * order. Symbolic links, dot entries, files and folders with an invalid
   * name or no schema file are skipped; a missing schema folder gives `[]`.
   * @throws ContentFolderError.
   */
  listTypeFolders(): Promise<string[]>;
  /**
   * The text of `<slug>/schema.json` exactly as stored, or `null` when the
   * folder or file is missing or is not a real directory or regular file.
   * @throws ContentFolderError for an invalid slug or any other failure.
   */
  readSchemaFile(slug: string): Promise<string | null>;
}

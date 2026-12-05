import { Inject, Injectable } from '@nestjs/common';

import { DESTRUCTIVE_SAVE_ACTIONS } from '../domain/ContentEngine.constants';
import type { ContentTypeDefinition } from '../domain/DefinitionSchema.rules';
import {
  validateCandidateDefinition,
  validateDefinition,
  type DefinitionValidationError,
} from '../domain/DefinitionValidator.rules';
import { isSchemaOnlyAllowed, keepDroppedTargets } from '../domain/KeptTargets.rules';
import {
  confirmsPlan,
  planContentMigration,
  renderMigrationSql,
  type DestructiveChange,
  type DestructiveDecision,
} from '../domain/SqlGenerator.rules';
import {
  CONTENT_FOLDER,
  ContentFolderExistsError,
  type ContentFolder,
  type DerivedContentFile,
} from './ContentEngine.port';

export type SaveMode = 'create' | 'update';

export interface SaveDefinitionInput {
  /** The submitted definition, unchecked. */
  definition: unknown;
  mode: SaveMode;
  derivedFiles: readonly DerivedContentFile[];
  /** The owner's answer to a save that deletes data; ignored when the plan deletes nothing. */
  destructive?: DestructiveDecision;
}

export type SaveDefinitionOutcome =
  | { status: 'saved'; files: string[]; migration: string | null }
  | { status: 'invalid'; errors: DefinitionValidationError[] }
  | { status: 'folder-pending' }
  | { status: 'file-exists' }
  | { status: 'file-not-found' }
  | { status: 'destructive'; changes: DestructiveChange[]; schemaOnlyAllowed: boolean };

/** One row of the schema folder list; `displayName` is null when the file holds none. */
export interface SchemaFileEntry {
  slug: string;
  displayName: string | null;
}

/** A schema file's text exactly as stored. */
export interface SchemaFileText {
  slug: string;
  json: string;
}

const UPDATE_LABEL_SUFFIX = '_update';

/** Migration labels hold `[a-z0-9_]` only, so each `-` of a slug becomes `_`. */
function migrationLabelOf(slug: string, mode: SaveMode): string {
  const base = slug.replaceAll('-', '_');
  return mode === 'update' ? `${base}${UPDATE_LABEL_SUFFIX}` : base;
}

function displayNameOf(schemaText: string | null): string | null {
  if (schemaText === null) return null;
  try {
    const parsed: unknown = JSON.parse(schemaText);
    return typeof parsed === 'object' &&
      parsed !== null &&
      'displayName' in parsed &&
      typeof parsed.displayName === 'string'
      ? parsed.displayName
      : null;
  } catch {
    return null;
  }
}

function slugOf(definition: unknown): unknown {
  return typeof definition === 'object' && definition !== null && 'slug' in definition
    ? definition.slug
    : undefined;
}

/**
 * Saves one content type definition into the schema folder with the migration
 * `content:generate` would write (SB-18 steps 1-5). It checks, plans and
 * writes through the content folder port; no database, registry or audit.
 */
@Injectable()
export class ContentTypeFilesService {
  constructor(@Inject(CONTENT_FOLDER) private readonly folder: ContentFolder) {}

  /** Every type folder with its file's `displayName`; a file that does not parse is still listed. */
  async listSchemaFiles(): Promise<SchemaFileEntry[]> {
    const slugs = await this.folder.listTypeFolders();
    return Promise.all(
      slugs.map(async (slug) => ({
        slug,
        displayName: displayNameOf(await this.folder.readSchemaFile(slug)),
      })),
    );
  }

  /** @returns null when the type has no schema file. */
  async readSchemaFile(slug: string): Promise<SchemaFileText | null> {
    const json = await this.folder.readSchemaFile(slug);
    return json === null ? null : { slug, json };
  }

  async saveDefinition(input: SaveDefinitionInput): Promise<SaveDefinitionOutcome> {
    const state = await this.folder.read();
    if (state.status === 'unloadable') return { status: 'folder-pending' };

    const submittedSlug = slugOf(input.definition);
    const exists = state.definitions.some(({ slug }) => slug === submittedSlug);
    // A duplicate slug is the clearer refusal than a validator collision, so it comes first.
    if (input.mode === 'create' && exists) return { status: 'file-exists' };

    const others =
      input.mode === 'update'
        ? state.definitions.filter(({ slug }) => slug !== submittedSlug)
        : state.definitions;
    const errors = validateCandidateDefinition(input.definition, others);
    if (errors.length > 0) return { status: 'invalid', errors };
    const validated = validateDefinition(input.definition);
    if (!validated.ok) return { status: 'invalid', errors: validated.errors };
    const definition = validated.definition;

    const current = planContentMigration({
      previous: state.snapshot,
      definitions: state.definitions,
      lastSequence: state.lastSequence,
      label: migrationLabelOf(definition.slug, input.mode),
    });
    if (current.status === 'planned') return { status: 'folder-pending' };

    if (input.mode === 'update' && !exists) return { status: 'file-not-found' };

    const next = sortBySlug([...others, definition]);
    const planned = planContentMigration({
      previous: state.snapshot,
      definitions: next,
      lastSequence: state.lastSequence,
      label: migrationLabelOf(definition.slug, input.mode),
    });
    if (planned.status === 'planned' && planned.plan.destructiveChanges.length > 0) {
      const { plan } = planned;
      const { destructive } = input;
      if (destructive === undefined || !confirmsPlan(plan, destructive)) {
        return {
          status: 'destructive',
          changes: plan.destructiveChanges,
          schemaOnlyAllowed: isSchemaOnlyAllowed(plan),
        };
      }
      const written =
        destructive.action === DESTRUCTIVE_SAVE_ACTIONS.SCHEMA_ONLY
          ? keepDroppedTargets(plan)
          : plan;
      return this.write(input, definition, next, { ...planned, plan: written }, destructive);
    }

    return this.write(input, definition, next, planned);
  }

  private async write(
    input: SaveDefinitionInput,
    definition: ContentTypeDefinition,
    next: readonly ContentTypeDefinition[],
    planned: ReturnType<typeof planContentMigration>,
    decision?: DestructiveDecision,
  ): Promise<SaveDefinitionOutcome> {
    try {
      const files = await this.folder.write({
        mode: input.mode,
        slug: definition.slug,
        schemaText: `${JSON.stringify(input.definition, null, 2)}\n`,
        migration:
          planned.status === 'planned'
            ? {
                fileName: planned.fileName,
                sql: renderMigrationSql(planned.plan, undefined, decision),
                snapshot: planned.plan.nextSnapshot,
              }
            : null,
        derivedFiles: input.derivedFiles.map((file) => ({
          fileName: file.fileName,
          text: file.render(next),
        })),
      });
      return {
        status: 'saved',
        files,
        migration: planned.status === 'planned' ? planned.fileName : null,
      };
    } catch (error) {
      if (error instanceof ContentFolderExistsError) return { status: 'file-exists' };
      throw error;
    }
  }
}

function sortBySlug(definitions: ContentTypeDefinition[]): ContentTypeDefinition[] {
  return definitions.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
}

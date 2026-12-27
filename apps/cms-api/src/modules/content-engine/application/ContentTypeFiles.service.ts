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
  hasSqlStatements,
  planContentMigration,
  renderMigrationSql,
  type DestructiveChange,
  type DestructiveDecision,
  type MigrationPlan,
} from '../domain/SqlGenerator.rules';
import {
  CONTENT_FOLDER,
  ContentFolderExistsError,
  ContentFolderStrayFileError,
  type ContentFolder,
  type ContentFolderChange,
  type ContentFolderState,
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

export interface DeleteDefinitionInput {
  slug: string;
  derivedFiles: readonly DerivedContentFile[];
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

type WriteMode = ContentFolderChange['mode'];
type RefusedPlan = Extract<SaveDefinitionOutcome, { status: 'destructive' }>;
type AcceptedPlan =
  { status: 'no-changes' } | { status: 'accepted'; plan: MigrationPlan; fileName: string };

const LABEL_SUFFIXES = { create: '', update: '_update', delete: '_delete' } as const;

/** Migration labels hold `[a-z0-9_]` only, so each `-` of a slug becomes `_`. */
function migrationLabelOf(slug: string, mode: WriteMode): string {
  return `${slug.replaceAll('-', '_')}${LABEL_SUFFIXES[mode]}`;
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

    if (!isInStep(state)) return { status: 'folder-pending' };

    if (input.mode === 'update' && !exists) return { status: 'file-not-found' };

    const next = sortBySlug([...others, definition]);
    const label = migrationLabelOf(definition.slug, input.mode);
    const plan = decidePlan(state, next, label, input.destructive);
    if (plan.status === 'destructive') return plan;
    const schemaText = `${JSON.stringify(input.definition, null, 2)}\n`;
    return this.write({ ...input, slug: definition.slug, schemaText }, next, plan);
  }

  /** Removes one type from the folder with the migration that drops or keeps its tables (SB-24). */
  async deleteDefinition(input: DeleteDefinitionInput): Promise<SaveDefinitionOutcome> {
    const state = await this.folder.read();
    if (state.status === 'unloadable' || !isInStep(state)) return { status: 'folder-pending' };
    const next = state.definitions.filter(({ slug }) => slug !== input.slug);
    if (next.length === state.definitions.length) return { status: 'file-not-found' };

    const label = migrationLabelOf(input.slug, 'delete');
    const plan = decidePlan(state, next, label, input.destructive);
    if (plan.status === 'destructive') return plan;
    return this.write({ ...input, mode: 'delete', schemaText: null }, next, plan);
  }

  private async write(
    input: Pick<ContentFolderChange, 'mode' | 'slug' | 'schemaText'> & DeleteDefinitionInput,
    next: readonly ContentTypeDefinition[],
    accepted: AcceptedPlan,
  ): Promise<SaveDefinitionOutcome> {
    const { mode, slug, schemaText } = input;
    const planned = accepted.status === 'accepted' ? accepted : null;
    const migration =
      planned !== null && hasSqlStatements(planned.plan)
        ? {
            fileName: planned.fileName,
            sql: renderMigrationSql(
              planned.plan,
              undefined,
              planned.plan.destructiveChanges.length > 0 ? input.destructive : undefined,
            ),
          }
        : null;
    try {
      const files = await this.folder.write({
        mode,
        slug,
        schemaText,
        migration,
        snapshot: planned?.plan.nextSnapshot ?? null,
        derivedFiles: input.derivedFiles.map((file) => ({
          fileName: file.fileName,
          text: file.render(next),
        })),
      });
      return { status: 'saved', files, migration: migration?.fileName ?? null };
    } catch (error) {
      if (error instanceof ContentFolderExistsError) return { status: 'file-exists' };
      if (error instanceof ContentFolderStrayFileError) return { status: 'folder-pending' };
      throw error;
    }
  }
}

type LoadedFolder = Extract<ContentFolderState, { status: 'loaded' }>;

/** The folder holds no change the snapshot misses, so a new migration holds this change only. */
function isInStep(state: LoadedFolder): boolean {
  const { snapshot: previous, definitions, lastSequence } = state;
  const plan = planContentMigration({ previous, definitions, lastSequence, label: '' });
  return plan.status === 'no-changes';
}

/** Plans the next folder content; a plan that deletes data needs the owner's matching decision. */
function decidePlan(
  state: LoadedFolder,
  next: readonly ContentTypeDefinition[],
  label: string,
  decision: DestructiveDecision | undefined,
): AcceptedPlan | RefusedPlan {
  const { snapshot: previous, lastSequence } = state;
  const planned = planContentMigration({ previous, definitions: next, lastSequence, label });
  if (planned.status === 'no-changes') return planned;
  const { plan, fileName } = planned;
  if (plan.destructiveChanges.length === 0) return { status: 'accepted', plan, fileName };
  if (decision === undefined || !confirmsPlan(plan, decision)) {
    return {
      status: 'destructive',
      changes: plan.destructiveChanges,
      schemaOnlyAllowed: isSchemaOnlyAllowed(plan),
    };
  }
  const isKeeping = decision.action === DESTRUCTIVE_SAVE_ACTIONS.SCHEMA_ONLY;
  return { status: 'accepted', plan: isKeeping ? keepDroppedTargets(plan) : plan, fileName };
}

function sortBySlug(definitions: ContentTypeDefinition[]): ContentTypeDefinition[] {
  return definitions.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
}

import { Inject, Injectable } from '@nestjs/common';

import { type IAppConfig } from '../../../config/AppConfig.setup';
import { APP_CONFIG } from '../../../config/Config.constants';
import { APP_LOGGER, type AppLogger } from '../../../infrastructure/logging/AppLogger.port';
import type { AccountActor } from '../../access';
import {
  ContentTypeFilesService,
  type DerivedContentFile,
  type SaveMode,
  type SchemaFileEntry,
  type SchemaFileText,
} from '../../content-engine';
import {
  schemaFileNotFound,
  schemaReadFailed,
  schemaSaveBusy,
  schemaSaveFailed,
  schemaSaveOff,
  schemaSaveRefusalOf,
} from '../domain/SchemaSave.rules';

/** DI token of the files a save derives from the definitions (the content SDL). */
export const SCHEMA_SAVE_DERIVED_FILES = Symbol('SCHEMA_SAVE_DERIVED_FILES');

export interface SchemaSaveStatus {
  enabled: boolean;
}

export interface SchemaSaveResult {
  files: string[];
  migration: string | null;
}

const LOG_CONTEXT = 'SchemaSave';

/**
 * Schema builder save (SB-15, SB-16, SB-18): the switch, one save at a time per
 * process, and the answer of each outcome. It writes through
 * `ContentTypeFilesService` only: no audit entry, no database row, no registry change.
 */
@Injectable()
export class SchemaSaveService {
  private isSaving = false;

  constructor(
    private readonly files: ContentTypeFilesService,
    @Inject(APP_CONFIG) private readonly config: IAppConfig,
    @Inject(APP_LOGGER) private readonly logger: AppLogger,
    @Inject(SCHEMA_SAVE_DERIVED_FILES) private readonly derivedFiles: readonly DerivedContentFile[],
  ) {}

  status(): SchemaSaveStatus {
    return { enabled: this.config.schemaSave.isEnabled };
  }

  /** Throws `SCHEMA_SAVE_OFF`; the route calls it before the body is read. */
  requireEnabled(): void {
    if (!this.config.schemaSave.isEnabled) throw schemaSaveOff();
  }

  /** SB-21: the types in the schema folder; no lock, no success log line. */
  async listFiles(): Promise<{ schemas: SchemaFileEntry[] }> {
    this.requireEnabled();
    return { schemas: await this.read(() => this.files.listSchemaFiles()) };
  }

  /** SB-21: one file's text as stored; `SCHEMA_FILE_NOT_FOUND` when there is none. */
  async readFile(slug: string): Promise<SchemaFileText> {
    this.requireEnabled();
    const file = await this.read(() => this.files.readSchemaFile(slug));
    if (!file) throw schemaFileNotFound();
    return file;
  }

  async save(
    actor: AccountActor,
    input: { definition: Record<string, unknown>; mode: SaveMode },
  ): Promise<SchemaSaveResult> {
    this.requireEnabled();
    if (this.isSaving) throw schemaSaveBusy();
    this.isSaving = true;
    try {
      const outcome = await this.run(input);
      if (outcome.status !== 'saved') throw schemaSaveRefusalOf(outcome);
      this.logger.info(
        `schema saved actor=${actor.accountId} slug=${String(input.definition.slug)} mode=${input.mode} migration=${outcome.migration ?? 'none'}`,
        LOG_CONTEXT,
      );
      return { files: outcome.files, migration: outcome.migration };
    } finally {
      this.isSaving = false;
    }
  }

  private async run(input: { definition: Record<string, unknown>; mode: SaveMode }) {
    try {
      return await this.files.saveDefinition({ ...input, derivedFiles: this.derivedFiles });
    } catch (error) {
      this.logger.error(
        `schema save failed: ${error instanceof Error ? error.name : 'unknown'}`,
        LOG_CONTEXT,
      );
      throw schemaSaveFailed();
    }
  }

  private async read<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      this.logger.error(
        `schema read failed: ${error instanceof Error ? error.name : 'unknown'}`,
        LOG_CONTEXT,
      );
      throw schemaReadFailed();
    }
  }
}

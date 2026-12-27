import { Inject, Injectable } from '@nestjs/common';

import { Clock } from '../../../common/time/Clock.service';
import { type IAppConfig } from '../../../config/AppConfig.setup';
import { APP_CONFIG } from '../../../config/Config.constants';
import { APP_LOGGER, type AppLogger } from '../../../infrastructure/logging/AppLogger.port';
import type { AccountActor } from '../../access';
import {
  ContentTypeFilesService,
  type DerivedContentFile,
  type DestructiveDecision,
  type DestructiveSaveAction,
  type SaveDefinitionOutcome,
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

/** The owner's answer to a save that deletes data (SB-22), as the route parsed it. */
export interface DestructiveConfirmation {
  action: DestructiveSaveAction;
  targets: string[];
}

export interface SchemaSaveInput {
  definition: Record<string, unknown>;
  mode: SaveMode;
  destructive?: DestructiveConfirmation | undefined;
}

export interface SchemaDeleteInput {
  slug: string;
  destructive?: DestructiveConfirmation | undefined;
}

const LOG_CONTEXT = 'SchemaSave';
const ISO_DATE_LENGTH = 10;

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
    private readonly clock: Clock,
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

  async save(actor: AccountActor, input: SchemaSaveInput): Promise<SchemaSaveResult> {
    const { destructive, ...rest } = input;
    const subject = { slug: String(input.definition.slug), mode: input.mode, destructive };
    return this.runAlone(actor, subject, (decision) =>
      this.files.saveDefinition({ ...rest, derivedFiles: this.derivedFiles, ...decision }),
    );
  }

  /** SB-24: takes the type out of the schema folder, under the same lock and refusals as a save. */
  async deleteType(actor: AccountActor, input: SchemaDeleteInput): Promise<SchemaSaveResult> {
    const { slug, destructive } = input;
    return this.runAlone(actor, { slug, mode: 'delete', destructive }, (decision) =>
      this.files.deleteDefinition({ slug, derivedFiles: this.derivedFiles, ...decision }),
    );
  }

  private async runAlone(
    actor: AccountActor,
    subject: {
      slug: string;
      mode: SaveMode | 'delete';
      destructive: DestructiveConfirmation | undefined;
    },
    change: (decision: { destructive?: DestructiveDecision }) => Promise<SaveDefinitionOutcome>,
  ): Promise<SchemaSaveResult> {
    this.requireEnabled();
    if (this.isSaving) throw schemaSaveBusy();
    this.isSaving = true;
    const { slug, mode, destructive } = subject;
    try {
      const outcome = await this.attempt(() => change(this.decisionOf(actor, destructive)));
      if (outcome.status !== 'saved') throw schemaSaveRefusalOf(outcome);
      const confirmed = destructive
        ? ` destructive=${destructive.action} targets=${destructive.targets.join(',')}`
        : '';
      this.logger.info(
        `schema saved actor=${actor.accountId} slug=${slug} mode=${mode} migration=${outcome.migration ?? 'none'}${confirmed}`,
        LOG_CONTEXT,
      );
      return { files: outcome.files, migration: outcome.migration };
    } finally {
      this.isSaving = false;
    }
  }

  /** The decider and the date come from the session and the server clock, never from the body. */
  private decisionOf(
    actor: AccountActor,
    destructive: DestructiveConfirmation | undefined,
  ): { destructive?: DestructiveDecision } {
    if (!destructive) return {};
    const decidedOn = new Date(this.clock.now()).toISOString().slice(0, ISO_DATE_LENGTH);
    return { destructive: { ...destructive, decidedBy: actor.accountId, decidedOn } };
  }

  private async attempt(
    change: () => Promise<SaveDefinitionOutcome>,
  ): Promise<SaveDefinitionOutcome> {
    try {
      return await change();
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

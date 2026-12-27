import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';

import { SLUG_PARAM } from '../../../common/constants/Api.constants';
import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import {
  ONE_MINUTE_MS,
  RATE_LIMIT_KEY_SOURCES,
  type RateLimitRule,
} from '../../../common/constants/Limits.constants';
import { Throttle } from '../../../common/guards/Throttle.guard';
import { parseRequest } from '../../../common/http/RequestParsing.rules';
import { requireOwnerActor, ReviewerReadable } from '../../access';
import {
  CHANGE_TARGET_PATTERN,
  DESTRUCTIVE_SAVE_ACTIONS,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
  type SchemaFileEntry,
  type SchemaFileText,
} from '../../content-engine';
import { JwtAuthGuard, type AuthenticatedRequest } from '../../identity';
import { ContentTypesService } from '../application/ContentTypes.service';
import {
  DEFINITION_VALIDATION_MODES,
  DefinitionValidationService,
  type DefinitionValidationResult,
} from '../application/DefinitionValidation.service';
import {
  SchemaSaveService,
  type SchemaSaveResult,
  type SchemaSaveStatus,
} from '../application/SchemaSave.service';
import type { ContentTypeView } from '../domain/ContentTypeView.rules';

/** SPEC §9 content types, read-only. `:slug` is a registry slug. */
export const CONTENT_TYPES_ROUTES = {
  ROOT: 'content-types',
  BY_SLUG: ':slug',
  VALIDATE: 'validate',
  SCHEMA_SAVE: 'schema-save',
  SCHEMA_DELETE: 'schema-save/delete',
  SCHEMA_FILES: 'schema-save/files',
  SCHEMA_FILE: 'schema-save/files/:slug',
} as const;

export const CONTENT_TYPES_RATE_LIMIT_POLICIES = {
  /** `POST /content-types/validate` (SB-10, D24): per owner, in memory. */
  DEFINITION_VALIDATE: [
    {
      name: 'definition-validate:actor',
      keySource: RATE_LIMIT_KEY_SOURCES.ACTOR,
      maxHits: 120,
      windowMs: ONE_MINUTE_MS,
    },
  ],
  /** `POST /content-types/schema-save` and its `/delete` (SB-18, SB-24, D24): one counter, per owner, in memory. */
  SCHEMA_SAVE: [
    {
      name: 'schema-save:actor',
      keySource: RATE_LIMIT_KEY_SOURCES.ACTOR,
      maxHits: 10,
      windowMs: ONE_MINUTE_MS,
    },
  ],
  /** Both `GET /content-types/schema-save/files` routes (SB-21, D24): one counter, per owner, in memory. */
  SCHEMA_FILES: [
    {
      name: 'schema-files:actor',
      keySource: RATE_LIMIT_KEY_SOURCES.ACTOR,
      maxHits: 60,
      windowMs: ONE_MINUTE_MS,
    },
  ],
} as const satisfies Record<string, readonly RateLimitRule[]>;

/** Two identifiers of at most 63 characters (PostgreSQL) and the dot; a save plans far fewer changes than the cap. */
const DESTRUCTIVE_TARGET_MAX_LENGTH = 127;
const DESTRUCTIVE_TARGETS_MAX = 500;

const schemaFileSlugSchema = z.string().max(SLUG_MAX_LENGTH).regex(SLUG_PATTERN);

/** `POST /content-types/validate`. Strict: unknown keys are rejected. */
const validateDefinitionSchema = z.strictObject({
  definition: z.record(z.string(), z.unknown()),
  mode: z.enum([DEFINITION_VALIDATION_MODES.CREATE, DEFINITION_VALIDATION_MODES.UPDATE]),
});

const destructiveSchema = z
  .strictObject({
    action: z.enum([DESTRUCTIVE_SAVE_ACTIONS.APPLY, DESTRUCTIVE_SAVE_ACTIONS.SCHEMA_ONLY]),
    targets: z
      .array(z.string().max(DESTRUCTIVE_TARGET_MAX_LENGTH).regex(CHANGE_TARGET_PATTERN))
      .min(1)
      .max(DESTRUCTIVE_TARGETS_MAX)
      .refine((targets) => new Set(targets).size === targets.length),
  })
  .optional();

/** `POST /content-types/schema-save` (SB-18, SB-22): the definition body plus the owner's optional confirmation. */
const saveSchemaBodySchema = validateDefinitionSchema.extend({
  destructive: destructiveSchema,
});

/** `POST /content-types/schema-save/delete` (SB-24). */
const deleteSchemaBodySchema = z.strictObject({
  slug: schemaFileSlugSchema,
  destructive: destructiveSchema,
});

/**
 * SPEC §9 content types, read-only. No `@RequirePermission`: the
 * subject is per type, so the service filters by `read` on each slug and
 * answers 404 for a type the caller cannot read.
 */
@Controller(CONTENT_TYPES_ROUTES.ROOT)
@UseGuards(JwtAuthGuard)
export class ContentTypesController {
  constructor(
    private readonly contentTypes: ContentTypesService,
    private readonly definitionValidation: DefinitionValidationService,
    private readonly schemaSave: SchemaSaveService,
  ) {}

  @Get()
  @ReviewerReadable()
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  async list(@Req() req: AuthenticatedRequest): Promise<{ data: ContentTypeView[] }> {
    return { data: await this.contentTypes.list(req.user.actor) };
  }

  /** Declared before `:slug` so the slug route never catches it (SB-16). */
  @Get(CONTENT_TYPES_ROUTES.SCHEMA_SAVE)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  schemaSaveStatus(@Req() req: AuthenticatedRequest): SchemaSaveStatus {
    requireOwnerActor(req.user.actor);
    return this.schemaSave.status();
  }

  /** Owner, then the switch, then the param (SB-21); declared before `:slug`. */
  @Get(CONTENT_TYPES_ROUTES.SCHEMA_FILES)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @Throttle(CONTENT_TYPES_RATE_LIMIT_POLICIES.SCHEMA_FILES)
  listSchemaFiles(@Req() req: AuthenticatedRequest): Promise<{ schemas: SchemaFileEntry[] }> {
    requireOwnerActor(req.user.actor);
    this.schemaSave.requireEnabled();
    return this.schemaSave.listFiles();
  }

  @Get(CONTENT_TYPES_ROUTES.SCHEMA_FILE)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @Throttle(CONTENT_TYPES_RATE_LIMIT_POLICIES.SCHEMA_FILES)
  readSchemaFile(
    @Req() req: AuthenticatedRequest,
    @Param(SLUG_PARAM) slug: string,
  ): Promise<SchemaFileText> {
    requireOwnerActor(req.user.actor);
    this.schemaSave.requireEnabled();
    return this.schemaSave.readFile(parseRequest(schemaFileSlugSchema, slug));
  }

  @Get(CONTENT_TYPES_ROUTES.BY_SLUG)
  @ReviewerReadable()
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  get(@Req() req: AuthenticatedRequest, @Param(SLUG_PARAM) slug: string): Promise<ContentTypeView> {
    return this.contentTypes.get(req.user.actor, slug);
  }

  /** Owner only (SB-10): the rule runs before the body is read, so a bad body is 403 for others. */
  @Post(CONTENT_TYPES_ROUTES.VALIDATE)
  @HttpCode(HttpStatus.OK)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @Throttle(CONTENT_TYPES_RATE_LIMIT_POLICIES.DEFINITION_VALIDATE)
  validate(
    @Req() req: AuthenticatedRequest,
    @Body() body: unknown,
  ): Promise<DefinitionValidationResult> {
    requireOwnerActor(req.user.actor);
    return this.definitionValidation.validate(parseRequest(validateDefinitionSchema, body));
  }

  /** Owner, then the switch, then the body (SB-18): a bad body is 403 for others and 404 while off. */
  @Post(CONTENT_TYPES_ROUTES.SCHEMA_SAVE)
  @HttpCode(HttpStatus.OK)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @Throttle(CONTENT_TYPES_RATE_LIMIT_POLICIES.SCHEMA_SAVE)
  saveSchema(@Req() req: AuthenticatedRequest, @Body() body: unknown): Promise<SchemaSaveResult> {
    const owner = requireOwnerActor(req.user.actor);
    this.schemaSave.requireEnabled();
    return this.schemaSave.save(owner, parseRequest(saveSchemaBodySchema, body));
  }
  /** The guards and their order are those of the save. */
  @Post(CONTENT_TYPES_ROUTES.SCHEMA_DELETE)
  @HttpCode(HttpStatus.OK)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @Throttle(CONTENT_TYPES_RATE_LIMIT_POLICIES.SCHEMA_SAVE)
  deleteSchema(@Req() req: AuthenticatedRequest, @Body() body: unknown): Promise<SchemaSaveResult> {
    const owner = requireOwnerActor(req.user.actor);
    this.schemaSave.requireEnabled();
    return this.schemaSave.deleteType(owner, parseRequest(deleteSchemaBodySchema, body));
  }
}

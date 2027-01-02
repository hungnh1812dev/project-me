import { API_ENDPOINTS } from '@config/Api.endpoints';
import { apiDetailsOf, apiFailureOf } from '@lib/ApiFailure.errors';
import type { AxiosInstance } from 'axios';

import type { DestructiveSaveAction } from './ContentTypes.constants';

/** Share of the admin form row a field takes. */
export type FieldWidth = '1/3' | '1/2' | 'full';

/** A field of a content type. */
export interface ContentTypeField {
  path: string;
  type: string;
  system: boolean;
  component: boolean;
  /** Admin label set in the definition; absent when none. */
  displayName?: string;
  /** Form row share; absent on components. */
  width?: FieldWidth;
  /** File kinds a `media` field accepts, as reported; absent when every kind is allowed. */
  allowedKinds?: string[];
  /** Present on a field a document must fill. */
  required?: true;
  /** Present on an `integer` that takes no negative value. */
  unsigned?: true;
  /** Allowed values of an `enumeration` field; absent on every other type. */
  options?: string[];
  /** Starting value of a new field input, in API value form; absent when none. */
  default?: unknown;
  repeatable: boolean;
  /** Child field whose value titles an item of a repeatable component; absent when unset. */
  titleField?: string;
  /** Child field whose value follows the title in the item header; absent when unset. */
  subtitleField?: string;
  rootScalar: boolean;
  conditionKind: string | null;
  sensitive: boolean;
}

export interface ContentType {
  slug: string;
  displayName: string;
  kind: string;
  draftAndPublish: boolean;
  fields: ContentTypeField[];
}

/** Content-type discovery, sorted by slug. */
export async function getContentTypes(client: AxiosInstance): Promise<ContentType[]> {
  const { data } = await client.get<{ data: ContentType[] }>(API_ENDPOINTS.CONTENT_TYPES.LIST);
  return data.data;
}

/** `create` checks a new type; `update` leaves out the registered type with the same slug. */
export type DefinitionValidationMode = 'create' | 'update';

export interface DefinitionValidationRequest {
  definition: object;
  mode: DefinitionValidationMode;
}

/** One rule a definition breaks; `path` points into the submitted definition. */
export interface DefinitionError {
  path: (string | number)[];
  rule: string;
  message: string;
}

export interface DefinitionValidation {
  valid: boolean;
  errors: DefinitionError[];
}

/** The owner's confirmation of a destructive save: the chosen action and the changes it covers. */
export interface DestructiveSaveConfirmation {
  action: DestructiveSaveAction;
  targets: string[];
}

export interface SchemaSaveRequest extends DefinitionValidationRequest {
  destructive?: DestructiveSaveConfirmation;
}

export interface SchemaDeleteRequest {
  slug: string;
  destructive?: DestructiveSaveConfirmation;
}

/** What the save and delete routes answer on success. */
export interface SchemaSaveResult {
  /** Written or removed files, relative to `apps/cms-api`. */
  files: string[];
  /** Name of the generated migration; null when the database does not change. */
  migration: string | null;
}

export interface SchemaSaveStatus {
  enabled: boolean;
}

/** One schema folder entry; `displayName` is null when the file has none. */
export interface SchemaFileEntry {
  slug: string;
  displayName: string | null;
}

export const SCHEMA_SAVE_ERROR_CODES = [
  'SCHEMA_SAVE_OFF',
  'SCHEMA_INVALID',
  'SCHEMA_FOLDER_PENDING',
  'SCHEMA_FILE_EXISTS',
  'SCHEMA_FILE_NOT_FOUND',
  'SCHEMA_SAVE_DESTRUCTIVE',
  'SCHEMA_SAVE_BUSY',
  'SCHEMA_SAVE_FAILED',
  'SCHEMA_READ_FAILED',
] as const;

/** A code the save route answers. */
export type SchemaSaveErrorCode = (typeof SCHEMA_SAVE_ERROR_CODES)[number];

/** A refused or failed save: the status, the save route code when it is one, and its details. */
export interface SchemaSaveFailure {
  status: number | undefined;
  /** Absent for a network failure, a throttle or any other code. */
  code: SchemaSaveErrorCode | undefined;
  /** Rule errors of a `422 SCHEMA_INVALID`; empty otherwise. */
  errors: DefinitionError[];
  /** Changes of a `409 SCHEMA_SAVE_DESTRUCTIVE`; empty otherwise. */
  changes: SchemaSaveChange[];
  /** True only when a `409` body says the schema-only action is allowed. */
  schemaOnlyAllowed: boolean;
}

/** One change a destructive save refuses without confirmation; `kind` is the server's change kind. */
export interface SchemaSaveChange {
  target: string;
  description: string;
  kind: string;
}

function schemaSaveChangesOf(value: unknown): SchemaSaveChange[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: Record<string, unknown> | null) =>
    typeof entry?.target === 'string' && typeof entry.description === 'string'
      ? [
          {
            target: entry.target,
            description: entry.description,
            kind: typeof entry.kind === 'string' ? entry.kind : '',
          },
        ]
      : [],
  );
}

function isSchemaSaveErrorCode(code: string | undefined): code is SchemaSaveErrorCode {
  return (SCHEMA_SAVE_ERROR_CODES as readonly string[]).includes(code ?? '');
}

/** Reads a failed save call: its code, `details.errors` and `details.changes`. */
export function schemaSaveFailureOf(error: unknown): SchemaSaveFailure {
  const failure = apiFailureOf(error);
  if (failure.kind !== 'http') {
    return {
      status: undefined,
      code: undefined,
      errors: [],
      changes: [],
      schemaOnlyAllowed: false,
    };
  }
  const details = apiDetailsOf(error);
  return {
    status: failure.status,
    code: isSchemaSaveErrorCode(failure.errorCode) ? failure.errorCode : undefined,
    errors: Array.isArray(details.errors) ? (details.errors as DefinitionError[]) : [],
    changes: schemaSaveChangesOf(details.changes),
    schemaOnlyAllowed: details.schemaOnlyAllowed === true,
  };
}

export function createContentTypesApi(client: AxiosInstance) {
  return {
    /** Sorted by slug. */
    listContentTypes: () => getContentTypes(client),
    /** Asks cms-api whether a candidate definition passes the content-engine validator. */
    validateDefinition: async (
      request: DefinitionValidationRequest,
    ): Promise<DefinitionValidation> => {
      const { data } = await client.post<DefinitionValidation>(
        API_ENDPOINTS.CONTENT_TYPES.VALIDATE,
        request,
      );
      return data;
    },
    /** Whether the owner's cms-api has the schema save switched on. */
    getSchemaSaveStatus: async (): Promise<SchemaSaveStatus> => {
      const { data } = await client.get<SchemaSaveStatus>(API_ENDPOINTS.CONTENT_TYPES.SCHEMA_SAVE);
      return data;
    },
    /** Writes the definition into the schema folder with its migration. */
    saveSchema: async (request: SchemaSaveRequest): Promise<SchemaSaveResult> => {
      const { data } = await client.post<SchemaSaveResult>(
        API_ENDPOINTS.CONTENT_TYPES.SCHEMA_SAVE,
        request,
      );
      return data;
    },
    /** Takes a type out of the schema folder; without a confirmation it answers the changes to confirm. */
    deleteSchema: async (request: SchemaDeleteRequest): Promise<SchemaSaveResult> => {
      const { data } = await client.post<SchemaSaveResult>(
        API_ENDPOINTS.CONTENT_TYPES.SCHEMA_DELETE,
        request,
      );
      return data;
    },
    /** Lists the schema folder's files, in slug order. */
    listSchemaFiles: async (): Promise<SchemaFileEntry[]> => {
      const { data } = await client.get<{ schemas: SchemaFileEntry[] }>(
        API_ENDPOINTS.CONTENT_TYPES.SCHEMA_FILES,
      );
      return data.schemas;
    },
    /** Reads one schema file as its unparsed text. */
    getSchemaFile: async (slug: string): Promise<string> => {
      const { data } = await client.get<{ slug: string; json: string }>(
        API_ENDPOINTS.CONTENT_TYPES.SCHEMA_FILE(slug),
      );
      return data.json;
    },
  };
}

export type ContentTypesApi = ReturnType<typeof createContentTypesApi>;

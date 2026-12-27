import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import * as contentTypesFacade from '.';

const INDEX_FILE = resolve(import.meta.dirname, 'index.ts');
const EXPORT_LIST = /export\s+(?:type\s+)?\{([^}]+)\}/g;

function namesExportedBy(file: string): string[] {
  return [...readFileSync(file, 'utf8').matchAll(EXPORT_LIST)]
    .flatMap(([, names = '']) => names.split(','))
    .map((name) => name.trim())
    .filter(Boolean)
    .sort();
}

describe('content-types facade', () => {
  it('exposes exactly the content-type model, its loader and the definition check', () => {
    expect(namesExportedBy(INDEX_FILE)).toEqual([
      'ContentType',
      'ContentTypeField',
      'ContentTypesApiProvider',
      'DESTRUCTIVE_SAVE_ACTION',
      'DESTRUCTIVE_SAVE_ACTIONS',
      'DefinitionCheckStatus',
      'DefinitionError',
      'DefinitionValidation',
      'DefinitionValidationMode',
      'DestructiveSaveAction',
      'DestructiveSaveConfirmation',
      'FieldWidth',
      'MAX_COMPONENT_DEPTH',
      'SchemaFileEntry',
      'SchemaSaveChange',
      'SchemaSaveErrorCode',
      'SchemaSaveFailure',
      'SchemaSaveRequest',
      'SchemaSaveResult',
      'getContentTypes',
      'schemaSaveFailureOf',
      'useContentTypesApi',
      'useContentTypesQuery',
      'useDefinitionValidation',
      'useDeleteSchema',
      'useLoadSchemaFile',
      'useSaveSchema',
      'useSchemaFiles',
      'useSchemaSaveStatus',
    ]);
    expect(Object.keys(contentTypesFacade).sort()).toEqual([
      'ContentTypesApiProvider',
      'DESTRUCTIVE_SAVE_ACTION',
      'DESTRUCTIVE_SAVE_ACTIONS',
      'MAX_COMPONENT_DEPTH',
      'getContentTypes',
      'schemaSaveFailureOf',
      'useContentTypesApi',
      'useContentTypesQuery',
      'useDefinitionValidation',
      'useDeleteSchema',
      'useLoadSchemaFile',
      'useSaveSchema',
      'useSchemaFiles',
      'useSchemaSaveStatus',
    ]);
  });
});

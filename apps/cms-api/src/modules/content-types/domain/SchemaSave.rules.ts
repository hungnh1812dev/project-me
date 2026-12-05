import { DOMAIN_ERROR_KINDS, DomainError } from '../../../common/errors/Domain.errors';
import type { SaveDefinitionOutcome } from '../../content-engine';

/** SB-15, SB-18: the error codes of the schema-save routes. */
export const SCHEMA_SAVE_ERROR_CODES = {
  OFF: 'SCHEMA_SAVE_OFF',
  INVALID: 'SCHEMA_INVALID',
  FOLDER_PENDING: 'SCHEMA_FOLDER_PENDING',
  FILE_EXISTS: 'SCHEMA_FILE_EXISTS',
  FILE_NOT_FOUND: 'SCHEMA_FILE_NOT_FOUND',
  DESTRUCTIVE: 'SCHEMA_SAVE_DESTRUCTIVE',
  BUSY: 'SCHEMA_SAVE_BUSY',
  FAILED: 'SCHEMA_SAVE_FAILED',
  READ_FAILED: 'SCHEMA_READ_FAILED',
} as const;

export const SCHEMA_SAVE_MESSAGES = {
  OFF: 'Saving to the schema folder is switched off.',
  INVALID: 'The definition is not valid.',
  FOLDER_PENDING: 'The schema folder has changes that no migration holds yet.',
  FILE_EXISTS: 'A content type with this slug already exists in the schema folder.',
  FILE_NOT_FOUND: 'No content type with this slug exists in the schema folder.',
  DESTRUCTIVE: "The save deletes data and needs the owner's confirmation.",
  BUSY: 'Another save is running.',
  FAILED: 'The save failed and no file was changed.',
  READ_FAILED: 'The schema folder could not be read.',
} as const;

export type SchemaSaveRefusal = Exclude<SaveDefinitionOutcome, { status: 'saved' }>;

function refusal(
  kind: (typeof DOMAIN_ERROR_KINDS)[keyof typeof DOMAIN_ERROR_KINDS],
  code: keyof typeof SCHEMA_SAVE_ERROR_CODES,
  details?: unknown,
): DomainError {
  return new DomainError({
    kind,
    errorCode: SCHEMA_SAVE_ERROR_CODES[code],
    message: SCHEMA_SAVE_MESSAGES[code],
    details,
  });
}

export const schemaSaveOff = (): DomainError => refusal(DOMAIN_ERROR_KINDS.NOT_FOUND, 'OFF');

/** Any thrown error of a save; the transport hides the message, so no path leaves. */
export const schemaSaveFailed = (): DomainError => refusal(DOMAIN_ERROR_KINDS.INTERNAL, 'FAILED');

/** Any thrown error of a read of the schema folder; no path leaves. */
export const schemaReadFailed = (): DomainError =>
  refusal(DOMAIN_ERROR_KINDS.INTERNAL, 'READ_FAILED');

export const schemaFileNotFound = (): DomainError =>
  refusal(DOMAIN_ERROR_KINDS.NOT_FOUND, 'FILE_NOT_FOUND');

export const schemaSaveBusy = (): DomainError => refusal(DOMAIN_ERROR_KINDS.CONFLICT, 'BUSY');

/** The answer for an outcome that wrote nothing. */
export function schemaSaveRefusalOf(outcome: SchemaSaveRefusal): DomainError {
  switch (outcome.status) {
    case 'invalid':
      return refusal(DOMAIN_ERROR_KINDS.UNPROCESSABLE, 'INVALID', { errors: outcome.errors });
    case 'folder-pending':
      return refusal(DOMAIN_ERROR_KINDS.CONFLICT, 'FOLDER_PENDING');
    case 'file-exists':
      return refusal(DOMAIN_ERROR_KINDS.CONFLICT, 'FILE_EXISTS');
    case 'file-not-found':
      return refusal(DOMAIN_ERROR_KINDS.NOT_FOUND, 'FILE_NOT_FOUND');
    case 'destructive':
      return refusal(DOMAIN_ERROR_KINDS.CONFLICT, 'DESTRUCTIVE', {
        changes: outcome.changes.map(({ target, description, kind }) => ({
          target,
          description,
          kind,
        })),
        schemaOnlyAllowed: outcome.schemaOnlyAllowed,
      });
  }
}

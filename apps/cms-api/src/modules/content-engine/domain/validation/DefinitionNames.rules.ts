import {
  DEFINITION_RULES,
  DISPLAY_NAME_MAX_LENGTH,
  ENGINE_RESERVED_NAMES,
  RESERVED_CONTENT_TYPE_SLUGS,
  SLUG_PATTERN,
  SQL_IDENTIFIER_PATTERN,
  SQL_RESERVED_WORDS,
  TABLE_PATH_SEPARATOR,
} from '../ContentEngine.constants';
import type { ContentTypeDefinition } from '../DefinitionSchema.rules';
import { rootTableName, toSqlIdentifier, type TablePlan } from '../Naming.rules';

export type DefinitionRule = (typeof DEFINITION_RULES)[keyof typeof DEFINITION_RULES];

export type DefinitionPath = (string | number)[];

/** One problem in a definition, shaped for the admin UI and the CLI. */
export interface DefinitionValidationError {
  /** JSON path inside the definition (prefixed with the list index in `validateDefinitions`). */
  path: DefinitionPath;
  rule: DefinitionRule;
  message: string;
}

export type DefinitionValidationResult =
  | { ok: true; definition: ContentTypeDefinition; tables: TablePlan[] }
  | { ok: false; errors: DefinitionValidationError[] };

export type DefinitionSetValidationResult =
  | {
      ok: true;
      definitions: { definition: ContentTypeDefinition; tables: TablePlan[] }[];
    }
  | { ok: false; errors: DefinitionValidationError[] };

const SQL_RESERVED = new Set<string>(SQL_RESERVED_WORDS);
const ENGINE_RESERVED = new Set<string>(ENGINE_RESERVED_NAMES);

function isWellFormedSqlIdentifier(identifier: string): boolean {
  return (
    SQL_IDENTIFIER_PATTERN.test(identifier) &&
    !identifier.includes(TABLE_PATH_SEPARATOR) &&
    !identifier.endsWith('_')
  );
}

export function checkSlug(slug: string, errors: DefinitionValidationError[]): void {
  const path = ['slug'];
  if (!SLUG_PATTERN.test(slug)) {
    errors.push({
      path,
      rule: DEFINITION_RULES.IDENTIFIER_INVALID,
      message: `Slug "${slug}" must be lowercase kebab-case: a letter first, then letters, digits and single hyphens (e.g. "cv-page").`,
    });
    return;
  }
  if (RESERVED_CONTENT_TYPE_SLUGS.has(slug)) {
    errors.push({
      path,
      rule: DEFINITION_RULES.SCHEMA_INVALID,
      message: `Slug "${slug}" is reserved for a route. Choose another slug.`,
    });
    return;
  }
  const table = rootTableName(slug);
  if (SQL_RESERVED.has(table)) {
    errors.push({
      path,
      rule: DEFINITION_RULES.IDENTIFIER_RESERVED,
      message: `Slug "${slug}" maps to "${table}", a reserved SQL word. Choose another slug.`,
    });
  }
}

const CONTROL_CHARACTER_PATTERN = /\p{Cc}/u;

export function checkDisplayName(
  displayName: string,
  path: DefinitionPath,
  errors: DefinitionValidationError[],
): void {
  const problem = displayNameProblem(displayName);
  if (problem === undefined) return;
  errors.push({
    path,
    rule: DEFINITION_RULES.DISPLAY_NAME_INVALID,
    message: `displayName ${problem}. It must be 1 to ${DISPLAY_NAME_MAX_LENGTH} characters, trimmed, on one line.`,
  });
}

function displayNameProblem(displayName: string): string | undefined {
  if (displayName === '') return 'is empty';
  if (displayName !== displayName.trim()) return 'has leading or trailing whitespace';
  if (CONTROL_CHARACTER_PATTERN.test(displayName)) {
    return 'holds a line break or another control character';
  }
  const length = [...displayName].length;
  if (length > DISPLAY_NAME_MAX_LENGTH) return `is ${length} characters long`;
  return undefined;
}

/**
 * Field names and `component` values both become table or column segments.
 * A component field's name is only an API key (it has no column and its table
 * segment comes from `component`), so it may be an SQL reserved word.
 */
export function checkIdentifier(
  value: string,
  label: string,
  path: DefinitionPath,
  errors: DefinitionValidationError[],
  { allowSqlReserved = false }: { allowSqlReserved?: boolean } = {},
): void {
  const identifier = toSqlIdentifier(value);
  if (!isWellFormedSqlIdentifier(identifier)) {
    errors.push({
      path,
      rule: DEFINITION_RULES.IDENTIFIER_INVALID,
      message: `${label} "${value}" maps to "${identifier}", which must match ${SQL_IDENTIFIER_PATTERN.source} without "__" or a trailing "_". Start with a lowercase letter and use only letters, digits and single underscores.`,
    });
  } else if (ENGINE_RESERVED.has(identifier)) {
    errors.push({
      path,
      rule: DEFINITION_RULES.IDENTIFIER_RESERVED,
      message: `${label} "${value}" maps to "${identifier}", a column the content engine owns. Rename it.`,
    });
  } else if (!allowSqlReserved && SQL_RESERVED.has(identifier)) {
    errors.push({
      path,
      rule: DEFINITION_RULES.IDENTIFIER_RESERVED,
      message: `${label} "${value}" maps to "${identifier}", a reserved SQL word. Rename it.`,
    });
  }
}

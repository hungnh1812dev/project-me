import { DEFINITION_RULES, MAX_IDENTIFIER_BYTES } from '../ContentEngine.constants';
import { identifierBytes, type TablePlan } from '../Naming.rules';
import type { DefinitionPath, DefinitionValidationError } from './DefinitionNames.rules';

/** `['fields', 2, 'name']` -> `fields[2].name`. */
export function formatDefinitionPath(path: DefinitionPath): string {
  return path.reduce<string>((text, segment) => {
    if (typeof segment === 'number') return `${text}[${segment}]`;
    return text === '' ? segment : `${text}.${segment}`;
  }, '');
}
function tooLong(name: string, path: DefinitionPath, what: string): DefinitionValidationError {
  return {
    path,
    rule: DEFINITION_RULES.IDENTIFIER_TOO_LONG,
    message: `${what} "${name}" is ${identifierBytes(name)} bytes; Postgres allows ${MAX_IDENTIFIER_BYTES}. Shorten the slug or field names on this path.`,
  };
}

export function checkLengths(tables: TablePlan[], errors: DefinitionValidationError[]): void {
  for (const table of tables) {
    if (identifierBytes(table.name) > MAX_IDENTIFIER_BYTES) {
      // Every relation name starts with the table name; one error is enough.
      errors.push(tooLong(table.name, table.namePath, 'Table name'));
      continue;
    }
    for (const relation of table.relationNames) {
      if (identifierBytes(relation.name) > MAX_IDENTIFIER_BYTES) {
        errors.push(tooLong(relation.name, relation.namePath, 'Index or constraint name'));
      }
    }
    for (const column of table.columns) {
      if (identifierBytes(column.name) > MAX_IDENTIFIER_BYTES) {
        errors.push(tooLong(column.name, [...column.path, 'name'], 'Column name'));
      }
    }
  }
}

export interface OwnedName {
  name: string;
  path: DefinitionPath;
}

/** Table, index and constraint names share one namespace in the content schema. */
export function schemaNames(tables: TablePlan[]): OwnedName[] {
  return tables.flatMap((table) => [
    { name: table.name, path: table.namePath },
    ...table.relationNames.map((relation) => ({
      name: relation.name,
      path: relation.namePath,
    })),
  ]);
}

/** Says where the earlier owner of a clashing name lives; the CLI names its path. */
export type DescribeNameOwner = (ownerPath: DefinitionPath) => string;

export function checkSchemaCollisions(
  names: OwnedName[],
  errors: DefinitionValidationError[],
  describeOwner: DescribeNameOwner = formatDefinitionPath,
): void {
  const owners = new Map<string, OwnedName>();
  for (const entry of names) {
    const owner = owners.get(entry.name);
    if (owner === undefined) {
      owners.set(entry.name, entry);
      continue;
    }
    errors.push({
      path: entry.path,
      rule: DEFINITION_RULES.IDENTIFIER_COLLISION,
      message: `Generated name "${entry.name}" is already used by ${describeOwner(owner.path)} in the "content" schema. Rename the slug or field.`,
    });
  }
}

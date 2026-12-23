import { DEFINITION_RULES } from './ContentEngine.constants';
import { contentTypeDefinitionSchema, type ContentTypeDefinition } from './DefinitionSchema.rules';
import { planTables, type TablePlan } from './Naming.rules';
import { checkFields, findTooDeepComponent } from './validation/DefinitionFields.rules';
import {
  checkDisplayName,
  checkSlug,
  type DefinitionSetValidationResult,
  type DefinitionValidationError,
  type DefinitionValidationResult,
} from './validation/DefinitionNames.rules';
import {
  checkLengths,
  checkSchemaCollisions,
  formatDefinitionPath,
  schemaNames,
  type DescribeNameOwner,
  type OwnedName,
} from './validation/SchemaNames.rules';

export type {
  DefinitionPath,
  DefinitionRule,
  DefinitionSetValidationResult,
  DefinitionValidationError,
  DefinitionValidationResult,
} from './validation/DefinitionNames.rules';
export { formatDefinitionPath } from './validation/SchemaNames.rules';

/**
 * Validates one definition: shape, then naming, depth, length and collision
 * rules. Collects every error instead of stopping at the first.
 */
export function validateDefinition(input: unknown): DefinitionValidationResult {
  const tooDeep = findTooDeepComponent(input);
  if (tooDeep !== undefined) return { ok: false, errors: [tooDeep] };

  const parsed = contentTypeDefinitionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => ({
        path: issue.path.filter(
          (segment): segment is string | number => typeof segment !== 'symbol',
        ),
        rule: DEFINITION_RULES.SCHEMA_INVALID,
        message: issue.message,
      })),
    };
  }

  const definition = parsed.data;
  const errors: DefinitionValidationError[] = [];
  checkSlug(definition.slug, errors);
  checkDisplayName(definition.displayName, ['displayName'], errors);
  checkFields(definition.fields, 0, [], errors);

  // Composition only makes sense on well-formed, depth-limited names.
  if (errors.length > 0) return { ok: false, errors };

  const tables = planTables(definition);
  checkLengths(tables, errors);
  checkSchemaCollisions(schemaNames(tables), errors);

  return errors.length > 0 ? { ok: false, errors } : { ok: true, definition, tables };
}

/**
 * Validates every definition, then checks generated names across all of
 * them (they share the `content` schema). Error paths start with the
 * definition's index in `inputs`.
 */
export function validateDefinitions(
  inputs: readonly unknown[],
  describeOwner?: DescribeNameOwner,
): DefinitionSetValidationResult {
  const errors: DefinitionValidationError[] = [];
  const valid: { definition: ContentTypeDefinition; tables: TablePlan[] }[] = [];
  const names: OwnedName[] = [];

  inputs.forEach((input, index) => {
    const validation = validateDefinition(input);
    if (!validation.ok) {
      errors.push(
        ...validation.errors.map((error) => ({
          ...error,
          path: [index, ...error.path],
        })),
      );
      return;
    }
    valid.push({
      definition: validation.definition,
      tables: validation.tables,
    });
    names.push(
      ...schemaNames(validation.tables).map((entry) => ({
        ...entry,
        path: [index, ...entry.path],
      })),
    );
  });

  checkSchemaCollisions(names, errors, describeOwner);

  return errors.length > 0 ? { ok: false, errors } : { ok: true, definitions: valid };
}

/**
 * Validates one candidate next to the registered definitions, as
 * `content:generate` validates the whole schema folder, and returns only
 * the candidate's errors with its list index removed. A clash with a
 * registered type names that type by its slug alone, never its paths.
 */
export function validateCandidateDefinition(
  candidate: unknown,
  registered: readonly ContentTypeDefinition[],
): DefinitionValidationError[] {
  const candidateIndex = registered.length;
  const result = validateDefinitions([...registered, candidate], ([ownerIndex, ...ownerPath]) => {
    const owner = typeof ownerIndex === 'number' ? registered[ownerIndex] : undefined;
    return owner === undefined
      ? formatDefinitionPath(ownerPath)
      : `the content type "${owner.slug}"`;
  });
  if (result.ok) return [];
  return result.errors
    .filter(({ path }) => path[0] === candidateIndex)
    .map(({ path: [, ...path], ...error }) => ({ ...error, path }));
}

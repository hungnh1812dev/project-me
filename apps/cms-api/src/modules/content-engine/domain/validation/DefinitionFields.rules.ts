import {
  DEFINITION_RULES,
  MAX_COMPONENT_DEPTH,
  PARSE_SAFE_NESTING_LIMIT,
} from '../ContentEngine.constants';
import { isComponentField, type FieldDefinition } from '../DefinitionSchema.rules';
import { toSqlIdentifier } from '../Naming.rules';
import {
  checkDisplayName,
  checkIdentifier,
  type DefinitionPath,
  type DefinitionValidationError,
} from './DefinitionNames.rules';
import { formatDefinitionPath } from './SchemaNames.rules';

export function checkFields(
  fields: FieldDefinition[],
  depth: number,
  path: DefinitionPath,
  errors: DefinitionValidationError[],
): void {
  const seen = new Map<string, string>();

  fields.forEach((field, index) => {
    const fieldPath = [...path, 'fields', index];
    const namePath = [...fieldPath, 'name'];
    const identifier = toSqlIdentifier(field.name);

    checkIdentifier(field.name, 'Field name', namePath, errors, {
      allowSqlReserved: isComponentField(field),
    });
    if (field.displayName !== undefined) {
      checkDisplayName(field.displayName, [...fieldPath, 'displayName'], errors);
    }
    if (isComponentField(field)) {
      checkIdentifier(field.component, 'Component', [...fieldPath, 'component'], errors);
    }

    const clash = seen.get(identifier);
    if (clash === undefined) {
      seen.set(identifier, field.name);
    } else {
      errors.push({
        path: namePath,
        rule: DEFINITION_RULES.IDENTIFIER_COLLISION,
        message: `Field name "${field.name}" and "${clash}" both map to "${identifier}" at this level. Rename one of them.`,
      });
    }

    if (isComponentField(field)) {
      const childDepth = depth + 1;
      if (childDepth > MAX_COMPONENT_DEPTH) {
        errors.push({
          path: fieldPath,
          rule: DEFINITION_RULES.COMPONENT_DEPTH_EXCEEDED,
          message: `Component "${field.name}" is at depth ${childDepth}; components may nest at most ${MAX_COMPONENT_DEPTH} levels below the root.`,
        });
        return;
      }
      checkFields(field.fields, childDepth, fieldPath, errors);
    }
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Finds the first component nested past the parse-safe limit in the raw input,
 * walking iteratively. The zod schema recurses through `fields`, so a deeper
 * input has to be refused before it is parsed.
 */
export function findTooDeepComponent(input: unknown): DefinitionValidationError | undefined {
  if (!isRecord(input)) return undefined;
  const pending: { fields: unknown; depth: number; path: DefinitionPath }[] = [
    { fields: input.fields, depth: 0, path: [] },
  ];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (!Array.isArray(next.fields)) continue;
    for (const [index, field] of next.fields.entries()) {
      if (!isRecord(field) || !Array.isArray(field.fields)) continue;
      const fieldPath = [...next.path, 'fields', index];
      const childDepth = next.depth + 1;
      if (childDepth > PARSE_SAFE_NESTING_LIMIT) {
        const name = typeof field.name === 'string' ? field.name : formatDefinitionPath(fieldPath);
        return {
          path: fieldPath,
          rule: DEFINITION_RULES.COMPONENT_DEPTH_EXCEEDED,
          message: `Component "${name}" is at depth ${childDepth}; components may nest at most ${MAX_COMPONENT_DEPTH} levels below the root.`,
        };
      }
      pending.push({ fields: field.fields, depth: childDepth, path: fieldPath });
    }
  }
  return undefined;
}

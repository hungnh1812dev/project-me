import type { SchemaField, SchemaTree } from '../canvas/SchemaTree.reducer';

export type ErrorPathPart = string | number;

export interface ErrorPathTarget {
  /** Field the path points into; `null` when it points at the type itself or nowhere. */
  fieldId: string | null;
  /** The key the path ends on (`name`, `slug`, `fields`); `undefined` when it ends on a field. */
  key: string | undefined;
  /** The list position the path ends on, such as the option of `options[1]`. */
  itemIndex?: number;
}

/** A validator error placed on the tree: the field and key it points at, with its message. */
export interface LocatedError extends ErrorPathTarget {
  message: string;
}

/** Follows `fields[i].fields[j].<key>` through the tree. */
export function fieldIdOfErrorPath(
  tree: SchemaTree,
  path: readonly ErrorPathPart[],
): ErrorPathTarget {
  let list: readonly SchemaField[] = tree.fields;
  let fieldId: string | null = null;
  let position = 0;
  while (path[position] === 'fields' && typeof path[position + 1] === 'number') {
    const field: SchemaField | undefined = list[path[position + 1] as number];
    if (!field) return { fieldId: null, key: undefined };
    fieldId = field.id;
    list = field.fields;
    position += 2;
  }
  const key = path[position];
  const target: ErrorPathTarget = { fieldId, key: key === undefined ? undefined : String(key) };
  const item = path[position + 1];
  return typeof item === 'number' ? { ...target, itemIndex: item } : target;
}

/** Renders `['fields', 5, 'fields', 2, 'name']` as `fields[5].fields[2].name`. */
export function formatErrorPath(path: readonly ErrorPathPart[]): string {
  return path.reduce<string>((text, part) => {
    if (typeof part === 'number') return `${text}[${part}]`;
    return text === '' ? part : `${text}.${part}`;
  }, '');
}

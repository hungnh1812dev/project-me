import { MAX_COMPONENT_DEPTH } from '@features/content-types';

import { COMPONENT_FIELD_TYPE } from '../rules/FieldTypes.registry';
import { ListOwnerId, OptionalFieldKey, SchemaField, SchemaTree } from './SchemaTree.model';

export const isComponent = (field: SchemaField) => field.type === COMPONENT_FIELD_TYPE;

/** How many component levels the field's subtree takes (0 for a non-component). */
function componentDepth(field: SchemaField): number {
  if (!isComponent(field)) return 0;
  return 1 + Math.max(0, ...field.fields.map(componentDepth));
}

export function findField(fields: readonly SchemaField[], id: string): SchemaField | undefined {
  for (const field of fields) {
    if (field.id === id) return field;
    const inChild = findField(field.fields, id);
    if (inChild) return inChild;
  }
  return undefined;
}

/** Level of the list a component owns (1 for a top-level component); root is 0. */
function levelOfList(
  fields: readonly SchemaField[],
  ownerId: ListOwnerId,
  level = 0,
): number | undefined {
  if (ownerId === null) return 0;
  for (const field of fields) {
    if (field.id === ownerId) return level + 1;
    const inChild = levelOfList(field.fields, ownerId, level + 1);
    if (inChild !== undefined) return inChild;
  }
  return undefined;
}

function collectIds(field: SchemaField): string[] {
  return [field.id, ...field.fields.flatMap(collectIds)];
}

export function updateList(
  fields: readonly SchemaField[],
  ownerId: ListOwnerId,
  update: (list: readonly SchemaField[]) => readonly SchemaField[],
): readonly SchemaField[] {
  if (ownerId === null) return update(fields);
  return fields.map((field) =>
    field.id === ownerId
      ? { ...field, fields: update(field.fields) }
      : field.fields.length > 0
        ? { ...field, fields: updateList(field.fields, ownerId, update) }
        : field,
  );
}

export function updateField(
  fields: readonly SchemaField[],
  id: string,
  update: (field: SchemaField) => SchemaField,
): readonly SchemaField[] {
  return fields.map((field) =>
    field.id === id
      ? update(field)
      : field.fields.length > 0
        ? { ...field, fields: updateField(field.fields, id, update) }
        : field,
  );
}

/** The list owner holding a field (`null` for the top level); undefined when the field is not in the tree. */
export function findParentId(
  fields: readonly SchemaField[],
  id: string,
  parentId: ListOwnerId = null,
): ListOwnerId | undefined {
  for (const field of fields) {
    if (field.id === id) return parentId;
    const inChild = findParentId(field.fields, id, field.id);
    if (inChild !== undefined) return inChild;
  }
  return undefined;
}

export function listOf(tree: SchemaTree, ownerId: ListOwnerId): readonly SchemaField[] | undefined {
  if (ownerId === null) return tree.fields;
  const owner = findField(tree.fields, ownerId);
  return owner && isComponent(owner) ? owner.fields : undefined;
}

export function fitsDepth(tree: SchemaTree, ownerId: ListOwnerId, subtreeDepth: number): boolean {
  const level = levelOfList(tree.fields, ownerId);
  return level !== undefined && level + subtreeDepth <= MAX_COMPONENT_DEPTH;
}

/** Whether a new component (or a retyped field) may sit in this list without passing the depth limit (SB-7). */
export function canPlaceComponentIn(tree: SchemaTree, ownerId: ListOwnerId): boolean {
  return fitsDepth(tree, ownerId, 1);
}

export function insertAt<T>(list: readonly T[], index: number, item: T): readonly T[] {
  const at = Math.min(Math.max(index, 0), list.length);
  return [...list.slice(0, at), item, ...list.slice(at)];
}

export function edited(tree: SchemaTree, changes: Partial<SchemaTree>): SchemaTree {
  return { ...tree, ...changes, changedSinceSnapshot: true };
}

export function withoutKeys(field: SchemaField, keys: readonly OptionalFieldKey[]): SchemaField {
  const next: SchemaField = {
    ...field,
    heldKeys: field.heldKeys.filter((key) => !keys.includes(key)),
  };
  for (const key of keys) delete next[key];
  return next;
}

/** Lists a field can move to (the root and components); never its own subtree, never past the depth limit. */
export function moveTargetsOf(
  tree: SchemaTree,
  fieldId: string,
): { parentId: ListOwnerId; level: number }[] {
  const field = findField(tree.fields, fieldId);
  if (!field) return [];
  const own = new Set(collectIds(field));
  const depth = componentDepth(field);
  const owners: ListOwnerId[] = [null];
  const walk = (list: readonly SchemaField[]) => {
    for (const item of list) {
      if (!isComponent(item)) continue;
      owners.push(item.id);
      walk(item.fields);
    }
  };
  walk(tree.fields);
  return owners
    .filter((ownerId) => ownerId === null || !own.has(ownerId))
    .flatMap((ownerId) => {
      const level = levelOfList(tree.fields, ownerId);
      return level !== undefined && level + depth <= MAX_COMPONENT_DEPTH
        ? [{ parentId: ownerId, level }]
        : [];
    });
}

export type TypeChangeRefusal = 'holdsFields' | 'tooDeep';

/** Why a field cannot take this type, or `undefined` when it can (SB-8, SB-7). */
export function typeChangeRefusal(
  tree: SchemaTree,
  fieldId: string,
  fieldType: string,
): TypeChangeRefusal | undefined {
  const field = findField(tree.fields, fieldId);
  if (!field) return undefined;
  const toComponent = fieldType === COMPONENT_FIELD_TYPE;
  if (!toComponent && field.fields.length > 0) return 'holdsFields';
  if (toComponent && !isComponent(field)) {
    const parentId = findParentId(tree.fields, fieldId) ?? null;
    if (!fitsDepth(tree, parentId, 1)) return 'tooDeep';
  }
  return undefined;
}

import type { UniqueIdentifier } from '@dnd-kit/core';

import { PALETTE_ID_PREFIX } from '../panels/FieldPalette';
import { COMPONENT_FIELD_TYPE } from '../rules/FieldTypes.registry';
import {
  canPlaceComponentIn,
  findParentId,
  listOf,
  moveTargetsOf,
  type ListOwnerId,
  type SchemaField,
  type SchemaTree,
} from './SchemaTree.reducer';

export const LIST_ID_PREFIX = 'list:';
const ROOT_LIST_KEY = 'root';

export const listDropId = (ownerId: ListOwnerId) => `${LIST_ID_PREFIX}${ownerId ?? ROOT_LIST_KEY}`;
export const isPaletteId = (id: UniqueIdentifier) => String(id).startsWith(PALETTE_ID_PREFIX);

export interface DropPlace {
  parentId: ListOwnerId;
  index: number;
}

/** Every list that can hold fields: the top level and each component. */
function listOwnersOf(tree: SchemaTree): ListOwnerId[] {
  const owners: ListOwnerId[] = [null];
  const walk = (fields: readonly SchemaField[]) => {
    for (const field of fields) {
      if (field.type !== COMPONENT_FIELD_TYPE) continue;
      owners.push(field.id);
      walk(field.fields);
    }
  };
  walk(tree.fields);
  return owners;
}

/** Lists the dragged item may be dropped into: `moveTargetsOf` for a field, the depth rule for a palette component (SB-7). */
export function allowedOwnersOf(
  tree: SchemaTree,
  activeId: UniqueIdentifier,
): ReadonlySet<ListOwnerId> {
  if (!isPaletteId(activeId)) {
    return new Set(moveTargetsOf(tree, String(activeId)).map((target) => target.parentId));
  }
  const type = String(activeId).slice(PALETTE_ID_PREFIX.length);
  return new Set(
    listOwnersOf(tree).filter(
      (ownerId) => type !== COMPONENT_FIELD_TYPE || canPlaceComponentIn(tree, ownerId),
    ),
  );
}

/** A list zone or a field row; a list zone counts as the end of its list. */
export function placeOf(
  tree: SchemaTree,
  activeId: UniqueIdentifier,
  overId: UniqueIdentifier,
  isBelowOver: boolean,
): DropPlace | null {
  const over = String(overId);
  if (over.startsWith(LIST_ID_PREFIX)) {
    const key = over.slice(LIST_ID_PREFIX.length);
    const parentId = key === ROOT_LIST_KEY ? null : key;
    const list = listOf(tree, parentId);
    return list === undefined ? null : { parentId, index: list.length };
  }
  const parentId = findParentId(tree.fields, over);
  const list = parentId === undefined ? undefined : listOf(tree, parentId);
  if (parentId === undefined || list === undefined) return null;
  const isSameList = list.some((field) => field.id === String(activeId));
  const overIndex = list.findIndex((field) => field.id === over);
  // Reaching a component row from above does not pass it: the row is a box around its own list. Whether the
  // sortable rows have already shifted aside (so the target flips between the sibling and the box) then no longer changes the place.
  const activeIndex = list.findIndex((field) => field.id === String(activeId));
  if (
    activeIndex >= 0 &&
    activeIndex < overIndex &&
    list[overIndex]?.type === COMPONENT_FIELD_TYPE
  ) {
    return { parentId, index: activeIndex };
  }
  return { parentId, index: overIndex + (!isSameList && isBelowOver ? 1 : 0) };
}

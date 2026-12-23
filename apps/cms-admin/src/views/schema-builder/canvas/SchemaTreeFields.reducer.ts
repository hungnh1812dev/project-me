import { COMPONENT_FIELD_TYPE, findVariant } from '../rules/FieldTypes.registry';
import {
  COPY_SUFFIX,
  ENUMERATION_FIELD_TYPE,
  FIELD_NAME_PREFIX,
  FieldKeyValue,
  isKeyAllowed,
  ListOwnerId,
  OptionalFieldKey,
  SchemaField,
  SchemaTree,
  SchemaTreeAction,
  TEXT_TYPES,
} from './SchemaTree.model';
import {
  edited,
  findField,
  findParentId,
  fitsDepth,
  insertAt,
  isComponent,
  listOf,
  moveTargetsOf,
  typeChangeRefusal,
  updateField,
  updateList,
  withoutKeys,
} from './SchemaTree.rules';

/** Lowest `field<n>` not used by a sibling. */
function freeFieldName(siblings: readonly SchemaField[]): string {
  const taken = new Set(siblings.map((field) => field.name));
  let n = 1;
  while (taken.has(`${FIELD_NAME_PREFIX}${n}`)) n += 1;
  return `${FIELD_NAME_PREFIX}${n}`;
}

function freeCopyName(name: string, siblings: readonly SchemaField[]): string {
  const taken = new Set(siblings.map((field) => field.name));
  let candidate = `${name}${COPY_SUFFIX}`;
  for (let n = 2; taken.has(candidate); n += 1) candidate = `${name}${COPY_SUFFIX}${n}`;
  return candidate;
}

function newField(id: string, name: string, type: string): SchemaField {
  const base = { id, name, type, unknownKeys: {}, fields: [] as readonly SchemaField[] };
  if (type === COMPONENT_FIELD_TYPE) return { ...base, component: name, heldKeys: ['component'] };
  if (type === ENUMERATION_FIELD_TYPE) return { ...base, options: [], heldKeys: ['options'] };
  return { ...base, heldKeys: [] };
}

/** Result of an add: the new tree and the id of the field it created. */
export function addField(
  tree: SchemaTree,
  parentId: ListOwnerId,
  index: number,
  fieldType: string,
): { tree: SchemaTree; fieldId: string } | undefined {
  const siblings = listOf(tree, parentId);
  if (!siblings) return undefined;
  const depth = fieldType === COMPONENT_FIELD_TYPE ? 1 : 0;
  if (!fitsDepth(tree, parentId, depth)) return undefined;
  const fieldId = `f${tree.nextFieldNumber}`;
  const field = newField(fieldId, freeFieldName(siblings), fieldType);
  return {
    fieldId,
    tree: edited(tree, {
      fields: updateList(tree.fields, parentId, (list) => insertAt(list, index, field)),
      lastAddedId: fieldId,
      nextFieldNumber: tree.nextFieldNumber + 1,
    }),
  };
}

function moveField(
  tree: SchemaTree,
  fieldId: string,
  parentId: ListOwnerId,
  index: number,
): SchemaTree {
  const field = findField(tree.fields, fieldId);
  if (!field) return tree;
  const allowed = moveTargetsOf(tree, fieldId).some((target) => target.parentId === parentId);
  if (!allowed) return tree;
  const without = updateList(tree.fields, findParentId(tree.fields, fieldId) ?? null, (list) =>
    list.filter((item) => item.id !== fieldId),
  );
  return edited(tree, {
    fields: updateList(without, parentId, (list) => insertAt(list, index, field)),
  });
}

function duplicateField(tree: SchemaTree, fieldId: string): SchemaTree {
  const source = findField(tree.fields, fieldId);
  const parentId = findParentId(tree.fields, fieldId);
  if (!source || parentId === undefined) return tree;
  const siblings = listOf(tree, parentId) ?? [];
  let next = tree.nextFieldNumber;
  const clone = (field: SchemaField): SchemaField => ({
    ...field,
    id: `f${next++}`,
    fields: field.fields.map(clone),
  });
  const copy = clone(source);
  const name = freeCopyName(source.name, siblings);
  const renamed: SchemaField = isComponent(copy)
    ? { ...copy, name, component: name }
    : { ...copy, name };
  const position = siblings.findIndex((item) => item.id === fieldId) + 1;
  return edited(tree, {
    fields: updateList(tree.fields, parentId, (list) => insertAt(list, position, renamed)),
    lastAddedId: renamed.id,
    nextFieldNumber: next,
  });
}

/** The keys that go with a key being cleared: no title means no subtitle; a component no longer repeatable has neither (SB-8). */
function keysDroppedWith(key: OptionalFieldKey, value: FieldKeyValue): OptionalFieldKey[] {
  if (key === 'repeatable' && value !== true) return ['titleField', 'subtitleField'];
  if (key === 'titleField' && value === undefined) return ['subtitleField'];
  return [];
}

/** The component with a renamed child: its title references follow the new name. */
function withRenamedChildReferences(
  component: SchemaField,
  oldName: string,
  newName: string,
): SchemaField {
  const next = { ...component };
  if (next.titleField === oldName) next.titleField = newName;
  if (next.subtitleField === oldName) next.subtitleField = newName;
  return next;
}

function setFieldKey(
  tree: SchemaTree,
  fieldId: string,
  key: 'name' | OptionalFieldKey,
  value: FieldKeyValue,
): SchemaTree {
  const field = findField(tree.fields, fieldId);
  if (!field) return tree;
  if (key !== 'name' && !isKeyAllowed(key, field.type)) return tree;
  if (key === 'name' && typeof value !== 'string') return tree;
  const parentId = findParentId(tree.fields, fieldId) ?? null;
  const renamedFrom = key === 'name' ? field.name : undefined;
  const fields = updateField(tree.fields, fieldId, (current) => {
    if (key === 'name') return { ...current, name: value as string };
    const cleared = withoutKeys(current, keysDroppedWith(key, value));
    if (value === undefined) return withoutKeys(cleared, [key]);
    return {
      ...cleared,
      [key]: value,
      heldKeys: cleared.heldKeys.includes(key) ? cleared.heldKeys : [...cleared.heldKeys, key],
    };
  });
  if (renamedFrom === undefined || parentId === null) return edited(tree, { fields });
  return edited(tree, {
    fields: updateField(fields, parentId, (parent) =>
      withRenamedChildReferences(parent, renamedFrom, value as string),
    ),
  });
}

function changeFieldType(tree: SchemaTree, fieldId: string, fieldType: string): SchemaTree {
  const field = findField(tree.fields, fieldId);
  if (!field || field.type === fieldType) return tree;
  if (typeChangeRefusal(tree, fieldId, fieldType) !== undefined) return tree;
  return edited(tree, {
    fields: updateField(tree.fields, fieldId, (current) => retyped(current, fieldType)),
  });
}

/** The field with a new type: keys the type does not allow are dropped, keys it starts with are added (SB-8). */
function retyped(field: SchemaField, fieldType: string): SchemaField {
  const keepsDefault =
    field.type === fieldType || (TEXT_TYPES.includes(field.type) && TEXT_TYPES.includes(fieldType));
  const dropped = field.heldKeys.filter(
    (key) => !isKeyAllowed(key, fieldType) || (key === 'default' && !keepsDefault),
  );
  let next = withoutKeys({ ...field, type: fieldType }, dropped);
  if (fieldType === COMPONENT_FIELD_TYPE) {
    next = { ...next, component: next.name, heldKeys: [...next.heldKeys, 'component'] };
  }
  if (fieldType === ENUMERATION_FIELD_TYPE) {
    next = { ...next, options: [], heldKeys: [...next.heldKeys, 'options'] };
  }
  return next;
}

/** Moves a field to a variant of its group: its type and the keys the variant presets; `unsigned` goes when the variant does not preset it. */
function changeFieldVariant(tree: SchemaTree, fieldId: string, variantKey: string): SchemaTree {
  const variant = findVariant(variantKey);
  const field = findField(tree.fields, fieldId);
  if (!variant || !field) return tree;
  return edited(tree, {
    fields: updateField(tree.fields, fieldId, (current) => {
      const next = withoutKeys(retyped(current, variant.type), ['unsigned']);
      if (!('unsigned' in variant)) return next;
      return { ...next, unsigned: true, heldKeys: [...next.heldKeys, 'unsigned'] };
    }),
  });
}

function deleteField(tree: SchemaTree, fieldId: string): SchemaTree {
  const parentId = findParentId(tree.fields, fieldId);
  if (parentId === undefined) return tree;
  return edited(tree, {
    fields: updateList(tree.fields, parentId, (list) => list.filter((item) => item.id !== fieldId)),
  });
}

/** The field-level actions of the schema tree; every other action is the entry reducer's. */
export function schemaFieldsReducer(tree: SchemaTree, action: SchemaTreeAction): SchemaTree {
  switch (action.type) {
    case 'addField':
      return addField(tree, action.parentId, action.index, action.fieldType)?.tree ?? tree;
    case 'moveField':
      return moveField(tree, action.fieldId, action.parentId, action.index);
    case 'duplicateField':
      return duplicateField(tree, action.fieldId);
    case 'deleteField':
      return deleteField(tree, action.fieldId);
    case 'setFieldKey':
      return setFieldKey(tree, action.fieldId, action.key, action.value);
    case 'changeFieldType':
      return changeFieldType(tree, action.fieldId, action.fieldType);
    case 'changeFieldVariant':
      return changeFieldVariant(tree, action.fieldId, action.variant);
    default:
      return tree;
  }
}

import {
  createNewSchemaTree,
  ImportedField,
  SchemaField,
  SchemaTree,
  SchemaTreeAction,
} from './SchemaTree.model';
import { edited } from './SchemaTree.rules';
import { schemaFieldsReducer } from './SchemaTreeFields.reducer';

export * from './SchemaTree.model';
export {
  canPlaceComponentIn,
  findField,
  findParentId,
  listOf,
  moveTargetsOf,
  typeChangeRefusal,
} from './SchemaTree.rules';
export type { TypeChangeRefusal } from './SchemaTree.rules';
export { addField } from './SchemaTreeFields.reducer';

function assignIds(
  fields: readonly ImportedField[],
  start: number,
): { fields: SchemaField[]; next: number } {
  let next = start;
  const build = (list: readonly ImportedField[]): SchemaField[] =>
    list.map(({ fields: children, ...rest }) => {
      const id = `f${next++}`;
      return { ...rest, id, fields: build(children ?? []) };
    });
  const built = build(fields);
  return { fields: built, next };
}

export function schemaTreeReducer(tree: SchemaTree, action: SchemaTreeAction): SchemaTree {
  switch (action.type) {
    case 'startNew':
      return createNewSchemaTree();
    case 'load': {
      const { fields, next } = assignIds(action.tree.fields, 1);
      return {
        ...action.tree,
        fields,
        changedSinceSnapshot: false,
        lastAddedId: null,
        nextFieldNumber: next,
      };
    }
    case 'snapshotTaken':
      return { ...tree, changedSinceSnapshot: false };
    case 'setTypeKey': {
      const { key, value } = action;
      if (key === 'slug') {
        return typeof value === 'string' ? edited(tree, { slug: value }) : tree;
      }
      const held =
        value === undefined
          ? tree.heldKeys.filter((heldKey) => heldKey !== key)
          : tree.heldKeys.includes(key)
            ? tree.heldKeys
            : [...tree.heldKeys, key];
      return edited(tree, { [key]: value, heldKeys: held });
    }
    default:
      return schemaFieldsReducer(tree, action);
  }
}

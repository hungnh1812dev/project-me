import {
  createNewSchemaTree,
  schemaTreeReducer,
  type SchemaTree,
  type SchemaTreeAction,
} from '@/views/schema-builder/canvas/SchemaTree.reducer';

export const run = (tree: SchemaTree, ...actions: SchemaTreeAction[]) =>
  actions.reduce(schemaTreeReducer, tree);

export const add = (
  tree: SchemaTree,
  fieldType: string,
  parentId: string | null = null,
  index = 99,
) =>
  schemaTreeReducer(tree, {
    type: 'addField',
    parentId,
    index,
    fieldType: fieldType as never,
  });

/** Nests `levels` components inside each other; returns the tree and the ids, outermost first. */
export function nested(levels: number) {
  let tree = createNewSchemaTree();
  const ids: string[] = [];
  for (let i = 0; i < levels; i += 1) {
    tree = add(tree, 'component', ids[i - 1] ?? null);
    ids.push(tree.lastAddedId as string);
  }
  return { tree, ids: ids as [string, string, string] };
}

export const names = (tree: SchemaTree) => tree.fields.map((field) => field.name);

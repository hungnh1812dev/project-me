import { MEDIA_FIELD_TYPE } from '../ContentEngine.constants';
import { isComponentField } from '../DefinitionSchema.rules';
import { relationNames, type TablePlan } from '../Naming.rules';
import { qualified, quoteIdentifier } from './TableDdl.rules';

export interface RenamedTable {
  from: TablePlan;
  to: TablePlan;
}

function rootTableNameOf(table: TablePlan, byName: ReadonlyMap<string, TablePlan>): string {
  let current = table;
  while (current.parentTable !== null) {
    const parent = byName.get(current.parentTable);
    if (parent === undefined) break;
    current = parent;
  }
  return current.name;
}

/**
 * Component tables whose name changed but whose place in the content type did
 * not (same root table and `apiPath`): the migration renames them and keeps
 * their rows. Root tables are named by slug and never renamed. Parents come
 * before children.
 */
export function pairRenamedTables(
  previousTables: readonly TablePlan[],
  nextTables: readonly TablePlan[],
): RenamedTable[] {
  const previousByName = new Map(previousTables.map((table) => [table.name, table]));
  const nextByName = new Map(nextTables.map((table) => [table.name, table]));
  const keyOf = (table: TablePlan, byName: ReadonlyMap<string, TablePlan>) =>
    `${rootTableNameOf(table, byName)}\u0000${table.apiPath}`;

  const goneByPlace = new Map<string, TablePlan>();
  for (const table of previousTables) {
    if (table.kind !== 'component' || nextByName.has(table.name)) continue;
    const key = keyOf(table, previousByName);
    if (goneByPlace.has(key)) {
      throw new Error(`Two removed tables share the place "${table.apiPath}" (${table.name})`);
    }
    goneByPlace.set(key, table);
  }

  const pairs: RenamedTable[] = [];
  for (const table of nextTables) {
    if (table.kind !== 'component' || previousByName.has(table.name)) continue;
    const from = goneByPlace.get(keyOf(table, nextByName));
    if (from !== undefined) pairs.push({ from, to: table });
  }
  return pairs;
}

export function renameTableSql({ from, to }: RenamedTable): string[] {
  const rename = (kind: 'CONSTRAINT' | 'INDEX', oldName: string, newName: string) =>
    kind === 'CONSTRAINT'
      ? `ALTER TABLE ${qualified(to.name)} RENAME CONSTRAINT ${quoteIdentifier(oldName)} TO ${quoteIdentifier(newName)};`
      : `ALTER INDEX ${qualified(oldName)} RENAME TO ${quoteIdentifier(newName)};`;
  const newColumnNames = new Set(to.columns.map((column) => column.name));
  const mediaColumns = from.columns.filter(
    (column) =>
      !isComponentField(column.field) &&
      column.field.type === MEDIA_FIELD_TYPE &&
      newColumnNames.has(column.name),
  );
  return [
    `ALTER TABLE ${qualified(from.name)} RENAME TO ${quoteIdentifier(to.name)};`,
    rename('CONSTRAINT', relationNames.primaryKey(from.name), relationNames.primaryKey(to.name)),
    rename(
      'CONSTRAINT',
      relationNames.parentForeignKey(from.name),
      relationNames.parentForeignKey(to.name),
    ),
    ...mediaColumns.map((column) =>
      rename(
        'CONSTRAINT',
        relationNames.mediaForeignKey(from.name, column.name),
        relationNames.mediaForeignKey(to.name, column.name),
      ),
    ),
    rename(
      'INDEX',
      relationNames.parentOrderIndex(from.name),
      relationNames.parentOrderIndex(to.name),
    ),
  ];
}

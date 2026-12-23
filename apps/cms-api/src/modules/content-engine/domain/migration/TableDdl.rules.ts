import {
  COMPONENT_SYSTEM_COLUMNS,
  CONTENT_DB_SCHEMA,
  ROOT_SYSTEM_COLUMNS,
} from '../ContentEngine.constants';
import { isComponentField } from '../DefinitionSchema.rules';
import { FIELD_TYPE_SPECS } from '../field-types';
import type { KeptDrop } from '../KeptTargets.rules';
import { relationNames, type ColumnPlan, type TablePlan } from '../Naming.rules';

type RootSystemColumn = (typeof ROOT_SYSTEM_COLUMNS)[number];
type ComponentSystemColumn = (typeof COMPONENT_SYSTEM_COLUMNS)[number];

/** DDL of engine-owned columns (SPEC §8.2). Typed so every column has one. */
const ROOT_SYSTEM_COLUMN_DDL: Record<RootSystemColumn, string> = {
  id: 'integer GENERATED ALWAYS AS IDENTITY',
  document_id: 'uuid NOT NULL',
  version: 'integer NOT NULL DEFAULT 1',
  published_at: 'timestamptz',
  locale: 'text',
  created_at: 'timestamptz NOT NULL DEFAULT now()',
  updated_at: 'timestamptz NOT NULL DEFAULT now()',
  created_by: 'integer',
  updated_by: 'integer',
};

const COMPONENT_SYSTEM_COLUMN_DDL: Record<ComponentSystemColumn, string> = {
  id: 'integer GENERATED ALWAYS AS IDENTITY',
  component_uid: 'uuid NOT NULL',
  parent_id: 'integer NOT NULL',
  order_index: 'integer NOT NULL DEFAULT 0',
};

const INDENT = '  ';

export function quoteIdentifier(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

export function qualified(table: string): string {
  return `${quoteIdentifier(CONTENT_DB_SCHEMA)}.${quoteIdentifier(table)}`;
}

/** Physical type of a column. Component fields never become columns. */
export function columnType(column: ColumnPlan): string {
  const { field } = column;
  if (isComponentField(field)) {
    throw new Error(`Component field "${field.name}" has no column type`);
  }
  return FIELD_TYPE_SPECS[field.type].columnType;
}

/**
 * Partial indexes on a root table for the admin list's default order
 * (`updatedAt` descending, then `id`), one per publish state. A list page of
 * either state reads the index in order instead of sorting the whole table.
 */
export function sortIndexPlans(table: string): { name: string; sql: string }[] {
  const target = qualified(table);
  const order = '("updated_at" DESC NULLS LAST, "id")';
  const draft = relationNames.draftUpdatedIndex(table);
  const published = relationNames.publishedUpdatedIndex(table);
  return [
    {
      name: draft,
      sql: `CREATE INDEX ${quoteIdentifier(draft)} ON ${target} ${order} WHERE "published_at" IS NULL;`,
    },
    {
      name: published,
      sql: `CREATE INDEX ${quoteIdentifier(published)} ON ${target} ${order} WHERE "published_at" IS NOT NULL;`,
    },
  ];
}

export function createTableSql(table: TablePlan): string[] {
  const systemDdl: Record<string, string> =
    table.kind === 'root' ? ROOT_SYSTEM_COLUMN_DDL : COMPONENT_SYSTEM_COLUMN_DDL;
  const lines = [
    ...table.systemColumns.map((name) => `${quoteIdentifier(name)} ${systemDdl[name]}`),
    ...table.columns.map((column) => `${quoteIdentifier(column.name)} ${columnType(column)}`),
    `CONSTRAINT ${quoteIdentifier(relationNames.primaryKey(table.name))} PRIMARY KEY ("id")`,
  ];
  if (table.parentTable !== null) {
    lines.push(
      `CONSTRAINT ${quoteIdentifier(relationNames.parentForeignKey(table.name))} FOREIGN KEY ("parent_id") REFERENCES ${qualified(table.parentTable)} ("id") ON DELETE CASCADE`,
    );
  }

  const target = qualified(table.name);
  const statements = [
    `CREATE TABLE ${target} (\n${lines.map((line) => `${INDENT}${line}`).join(',\n')}\n);`,
  ];
  if (table.kind === 'root') {
    statements.push(
      `CREATE UNIQUE INDEX ${quoteIdentifier(relationNames.draftUnique(table.name))} ON ${target} ("document_id") WHERE "published_at" IS NULL;`,
      `CREATE UNIQUE INDEX ${quoteIdentifier(relationNames.publishedUnique(table.name))} ON ${target} ("document_id") WHERE "published_at" IS NOT NULL;`,
      `CREATE INDEX ${quoteIdentifier(relationNames.publishedListIndex(table.name))} ON ${target} ("published_at", "created_at" DESC);`,
      ...sortIndexPlans(table.name).map(({ sql }) => sql),
    );
  } else {
    statements.push(
      `CREATE INDEX ${quoteIdentifier(relationNames.parentOrderIndex(table.name))} ON ${target} ("parent_id", "order_index");`,
    );
  }
  return statements;
}

export function dropColumnSql(table: string, column: string): string {
  return `ALTER TABLE ${qualified(table)} DROP COLUMN ${quoteIdentifier(column)};`;
}

export function keptDropSql({ ddl }: KeptDrop): string[] {
  if (ddl === null) return [];
  return [
    ddl.column === undefined
      ? `DROP TABLE ${qualified(ddl.table)};`
      : dropColumnSql(ddl.table, ddl.column),
  ];
}

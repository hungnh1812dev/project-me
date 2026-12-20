import { createHash } from 'node:crypto';

import {
  COMPONENT_SYSTEM_COLUMNS,
  CONTENT_DB_SCHEMA,
  DESTRUCTIVE_CHANGE_KINDS,
  DESTRUCTIVE_SAVE_ACTIONS,
  HASH_ALGORITHM,
  MEDIA_FIELD_TYPE,
  MIGRATION_SEQUENCE_DIGITS,
  ROOT_SYSTEM_COLUMNS,
  SNAPSHOT_FORMAT_VERSION,
  type DestructiveChangeKind,
  type DestructiveSaveAction,
} from './ContentEngine.constants';
import type { DataStep } from './DataStep.rules';
import { isComponentField, type ContentTypeDefinition } from './DefinitionSchema.rules';
import { FIELD_TYPE_SPECS } from './field-types';
import {
  isSchemaOnlyAllowed,
  planKeptTargets,
  type KeptDrop,
  type KeptTarget,
} from './KeptTargets.rules';
import { planTables, relationNames, type ColumnPlan, type TablePlan } from './Naming.rules';

/**
 * Pure part of `content:generate`: turns the previous snapshot and the
 * current definitions into DDL. Every identifier comes from `planTables()`
 * (validated against `^[a-z][a-z0-9_]*$`) and is quoted; no request input
 * ever reaches this code.
 */

export interface SnapshotEntry {
  hash: string;
  definition: ContentTypeDefinition;
  /** Names of the root table's sort indexes; absent in snapshots written before they existed. */
  indexes?: string[];
}

/** State of all definitions as of the latest generated migration. */
export interface DefinitionSnapshot {
  formatVersion: typeof SNAPSHOT_FORMAT_VERSION;
  contentTypes: Record<string, SnapshotEntry>;
  /** Columns and tables a schema save left in the database (CM-16); absent when none. */
  kept?: KeptTarget[];
}

/** A change that can lose data. `target` is `<table>.<column>` or `<table>` (a dropped table). */
export interface DestructiveChange {
  target: string;
  description: string;
  kind: DestructiveChangeKind;
}

export interface MigrationPlan {
  /** DDL statements that keep data (renames, creates, added columns), each terminated with `;`. */
  statements: string[];
  /** Type changes, dropped columns and dropped tables (children first): run after the data step. */
  destructiveStatements: string[];
  destructiveChanges: DestructiveChange[];
  /** Drops of kept columns and tables (name reuse, dropped parent): run before the additive statements. */
  keptDropStatements: string[];
  /** Entries `snapshot.kept` gains when the dropped columns and tables are kept instead of dropped. */
  keepableTargets: KeptTarget[];
  /** `<old> -> <new>` per table renamed with its data (not destructive). */
  renamedTables: string[];
  /** Slugs whose definition hash changed, appeared or disappeared. */
  changedSlugs: string[];
  /** The snapshot to store once this plan is written. */
  nextSnapshot: DefinitionSnapshot;
}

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

function qualified(table: string): string {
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

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, child]) => [key, sortKeys(child)]),
    );
  }
  return value;
}

/** Stable hash: key order does not matter, field order does. */
export function hashDefinition(definition: ContentTypeDefinition): string {
  return createHash(HASH_ALGORITHM)
    .update(JSON.stringify(sortKeys(definition)))
    .digest('hex');
}

export function emptySnapshot(): DefinitionSnapshot {
  return { formatVersion: SNAPSHOT_FORMAT_VERSION, contentTypes: {} };
}

export function buildSnapshot(definitions: readonly ContentTypeDefinition[]): DefinitionSnapshot {
  const sorted = [...definitions].sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  return {
    formatVersion: SNAPSHOT_FORMAT_VERSION,
    contentTypes: Object.fromEntries(
      sorted.map((definition) => [
        definition.slug,
        {
          hash: hashDefinition(definition),
          definition,
          indexes: sortIndexPlans(rootTableNameOfDefinition(definition)).map(({ name }) => name),
        },
      ]),
    ),
  };
}

function rootTableNameOfDefinition(definition: ContentTypeDefinition): string {
  const root = planTables(definition).find((table) => table.kind === 'root');
  if (root === undefined) throw new Error(`Content type "${definition.slug}" has no root table`);
  return root.name;
}

/**
 * Partial indexes on a root table for the admin list's default order
 * (`updatedAt` descending, then `id`), one per publish state. A list page of
 * either state reads the index in order instead of sorting the whole table.
 */
function sortIndexPlans(table: string): { name: string; sql: string }[] {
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

function sameNames(a: readonly string[], b: readonly string[]): boolean {
  const left = [...a].sort();
  const right = [...b].sort();
  return left.length === right.length && left.every((name, index) => name === right[index]);
}

function createTableSql(table: TablePlan): string[] {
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

function dropColumnSql(table: string, column: string): string {
  return `ALTER TABLE ${qualified(table)} DROP COLUMN ${quoteIdentifier(column)};`;
}

function keptDropSql({ ddl }: KeptDrop): string[] {
  if (ddl === null) return [];
  return [
    ddl.column === undefined
      ? `DROP TABLE ${qualified(ddl.table)};`
      : dropColumnSql(ddl.table, ddl.column),
  ];
}

function tablesOf(snapshot: DefinitionSnapshot): TablePlan[] {
  return Object.values(snapshot.contentTypes).flatMap((entry) => planTables(entry.definition));
}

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

function renameTableSql({ from, to }: RenamedTable): string[] {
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

export function migrationFileName(sequence: number, label: string): string {
  return `${String(sequence).padStart(MIGRATION_SEQUENCE_DIGITS, '0')}_${label}.sql`;
}

/** The migration `content:generate` and the schema save write next, or none when nothing changed. */
export type ContentMigrationPlan =
  { status: 'no-changes' } | { status: 'planned'; plan: MigrationPlan; fileName: string };

/**
 * The plan step both writers share: diff against the snapshot, then the next
 * file name from the last migration's sequence. SQL comes from
 * `renderMigrationSql`, which needs the caller's data step.
 */
export function planContentMigration(input: {
  previous: DefinitionSnapshot;
  definitions: readonly ContentTypeDefinition[];
  lastSequence: number;
  label: string;
}): ContentMigrationPlan {
  const plan = planMigration(input.previous, input.definitions);
  if (plan.changedSlugs.length === 0) return { status: 'no-changes' };
  return {
    status: 'planned',
    plan,
    fileName: migrationFileName(input.lastSequence + 1, input.label),
  };
}

/**
 * Diffs the previous snapshot against the current (already validated)
 * definitions. Additions come first in parent-before-child order; type changes
 * and drops (tables children first) are kept apart so a data step can run before them.
 */
export function planMigration(
  previous: DefinitionSnapshot,
  definitions: readonly ContentTypeDefinition[],
): MigrationPlan {
  const nextSnapshot = buildSnapshot(definitions);
  const previousTables = new Map(tablesOf(previous).map((table) => [table.name, table]));
  const nextTables = tablesOf(nextSnapshot);
  const nextNames = new Set(nextTables.map((table) => table.name));
  const renames = pairRenamedTables([...previousTables.values()], nextTables);
  const oldNameOf = new Map(renames.map(({ from, to }) => [to.name, from.name]));
  const renamedFromNames = new Set(renames.map(({ from }) => from.name));
  const newNameOf = new Map(renames.map(({ from, to }) => [from.name, to.name]));

  const statements: string[] = [];
  const destructiveStatements: string[] = [];
  const destructiveChanges: DestructiveChange[] = [];
  const keepableTargets: KeptTarget[] = [];
  const addedColumns: string[] = [];
  const renamedComments = renames.map(({ from, to }) => `${from.name} -> ${to.name}`);

  if (Object.keys(previous.contentTypes).length === 0 && nextTables.length) {
    statements.push(`CREATE SCHEMA IF NOT EXISTS ${quoteIdentifier(CONTENT_DB_SCHEMA)};`);
  }

  for (const rename of renames) statements.push(...renameTableSql(rename));

  for (const table of nextTables) {
    const before = previousTables.get(oldNameOf.get(table.name) ?? table.name);
    if (before === undefined) {
      statements.push(...createTableSql(table));
      continue;
    }
    const target = qualified(table.name);
    const oldColumns = new Map(before.columns.map((column) => [column.name, column]));
    const newColumnNames = new Set(table.columns.map((column) => column.name));

    for (const column of table.columns) {
      const old = oldColumns.get(column.name);
      const type = columnType(column);
      if (old === undefined) {
        addedColumns.push(`${table.name}.${column.name}`);
        statements.push(
          `ALTER TABLE ${target} ADD COLUMN ${quoteIdentifier(column.name)} ${type};`,
        );
      } else if (columnType(old) !== type) {
        const name = quoteIdentifier(column.name);
        destructiveStatements.push(
          `ALTER TABLE ${target} ALTER COLUMN ${name} TYPE ${type} USING ${name}::${type};`,
        );
        destructiveChanges.push({
          target: `${table.name}.${column.name}`,
          description: `Change type of ${table.name}.${column.name} from ${columnType(old)} to ${type}`,
          kind: DESTRUCTIVE_CHANGE_KINDS.CHANGE_TYPE,
        });
      }
    }
    for (const old of before.columns) {
      if (!newColumnNames.has(old.name)) {
        destructiveStatements.push(dropColumnSql(table.name, old.name));
        destructiveChanges.push({
          target: `${table.name}.${old.name}`,
          description: `Drop column ${table.name}.${old.name}`,
          kind: DESTRUCTIVE_CHANGE_KINDS.DROP_COLUMN,
        });
        keepableTargets.push({ target: `${table.name}.${old.name}` });
      }
    }
  }

  // Sort indexes of root tables that already existed: create the missing ones
  // (a snapshot from before they existed has none), drop the ones no longer planned.
  for (const [slug, entry] of Object.entries(nextSnapshot.contentTypes)) {
    const root = rootTableNameOfDefinition(entry.definition);
    if (!previousTables.has(root)) continue;
    const before = previous.contentTypes[slug]?.indexes ?? [];
    const wanted = entry.indexes ?? [];
    for (const { name, sql } of sortIndexPlans(root)) {
      if (!before.includes(name)) statements.push(sql);
    }
    for (const name of before) {
      if (!wanted.includes(name)) statements.push(`DROP INDEX ${qualified(name)};`);
    }
  }

  const dropped = [...previousTables.values()]
    .filter((table) => !nextNames.has(table.name) && !renamedFromNames.has(table.name))
    .reverse();
  for (const table of dropped) {
    destructiveStatements.push(`DROP TABLE ${qualified(table.name)};`);
    destructiveChanges.push({
      target: table.name,
      description: `Drop table ${table.name}`,
      kind: DESTRUCTIVE_CHANGE_KINDS.DROP_TABLE,
    });
    const parent = table.parentTable;
    keepableTargets.push({
      target: table.name,
      ...(parent === null ? {} : { parent: newNameOf.get(parent) ?? parent }),
    });
  }

  const kept = planKeptTargets({
    previousKept: previous.kept ?? [],
    renamedTables: renames.map(({ from, to }) => ({ from: from.name, to: to.name })),
    droppedTables: dropped.map((table) => table.name),
    createdTables: [
      ...nextTables.filter((table) => !previousTables.has(oldNameOf.get(table.name) ?? table.name)),
      ...renames.map(({ to }) => to),
    ].map((table) => table.name),
    addedColumns,
  });
  const keptDropStatements = kept.drops.flatMap(keptDropSql);
  destructiveChanges.push(
    ...kept.drops.map(({ target, description }) => ({
      target,
      description,
      kind: DESTRUCTIVE_CHANGE_KINDS.DROP_KEPT,
    })),
  );
  if (kept.nextKept.length > 0) nextSnapshot.kept = kept.nextKept;

  const slugs = new Set([
    ...Object.keys(previous.contentTypes),
    ...Object.keys(nextSnapshot.contentTypes),
  ]);
  const changedSlugs = [...slugs]
    .filter(
      (slug) =>
        previous.contentTypes[slug]?.hash !== nextSnapshot.contentTypes[slug]?.hash ||
        !sameNames(
          previous.contentTypes[slug]?.indexes ?? [],
          nextSnapshot.contentTypes[slug]?.indexes ?? [],
        ),
    )
    .sort();

  return {
    statements,
    destructiveStatements,
    destructiveChanges,
    keptDropStatements,
    keepableTargets,
    renamedTables: renamedComments,
    changedSlugs,
    nextSnapshot,
  };
}

/** The owner's answer to a plan that deletes data (SB-22); `decidedOn` is `YYYY-MM-DD`. */
export interface DestructiveDecision {
  action: DestructiveSaveAction;
  targets: string[];
  decidedBy: number;
  decidedOn: string;
}

/** True when the decision names exactly the plan's change targets and its action is allowed for the plan. */
export function confirmsPlan(
  plan: Pick<MigrationPlan, 'destructiveChanges'>,
  decision: DestructiveDecision,
): boolean {
  const planned = new Set(plan.destructiveChanges.map(({ target }) => target));
  const named = new Set(decision.targets);
  const namesExactTargets =
    named.size === decision.targets.length &&
    named.size === planned.size &&
    [...named].every((target) => planned.has(target));
  if (!namesExactTargets) return false;
  return (
    decision.action === DESTRUCTIVE_SAVE_ACTIONS.APPLY ||
    (decision.action === DESTRUCTIVE_SAVE_ACTIONS.SCHEMA_ONLY && isSchemaOnlyAllowed(plan))
  );
}

function decisionLines(plan: MigrationPlan, decision: DestructiveDecision): string[] {
  const verb = decision.action === DESTRUCTIVE_SAVE_ACTIONS.APPLY ? 'Discards' : 'Kept';
  return plan.destructiveChanges.map(
    ({ target }) =>
      `-- ${verb} ${target}: owner ${decision.decidedBy}, ${decision.decidedOn}, schema save`,
  );
}

/**
 * File body of a migration: drops of kept targets, additive statements, the
 * data step (when given), then the destructive statements. Metadata-only changes produce a comment-only file.
 */
export function renderMigrationSql(
  plan: MigrationPlan,
  dataStep?: DataStep,
  decision?: DestructiveDecision,
): string {
  const header = [
    '-- Generated by content:generate. Never edit a migration once applied.',
    `-- Content types: ${plan.changedSlugs.join(', ')}`,
  ];
  const hasDdl =
    plan.statements.length + plan.destructiveStatements.length + plan.keptDropStatements.length > 0;
  if (!hasDdl) {
    header.push('-- Definition metadata only: no DDL needed.');
  }
  const renamed = plan.renamedTables.map((rename) => `-- Renamed ${rename}`);
  const declared = [
    ...(dataStep?.declarations ?? []).map(({ target, kind, reason }) =>
      kind === 'carries' ? `-- Carries ${target}` : `-- Discards ${target}: ${reason}`,
    ),
    ...(decision === undefined ? [] : decisionLines(plan, decision)),
  ];
  const dataStepLines =
    dataStep === undefined ? [] : ['', '-- Data step (begin)', dataStep.body, '-- Data step (end)'];
  const destructive =
    plan.destructiveStatements.length === 0 ? [] : ['', ...plan.destructiveStatements];
  const keptDrops = plan.keptDropStatements.length === 0 ? [] : ['', ...plan.keptDropStatements];
  return `${[...header, ...renamed, ...declared, ...keptDrops, '', ...plan.statements, ...dataStepLines, ...destructive].join('\n')}\n`;
}

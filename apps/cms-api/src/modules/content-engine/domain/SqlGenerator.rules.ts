import {
  CONTENT_DB_SCHEMA,
  DESTRUCTIVE_CHANGE_KINDS,
  MIGRATION_SEQUENCE_DIGITS,
} from './ContentEngine.constants';
import type { ContentTypeDefinition } from './DefinitionSchema.rules';
import { planKeptTargets, type KeptTarget } from './KeptTargets.rules';
import type {
  DefinitionSnapshot,
  DestructiveChange,
  MigrationPlan,
} from './migration/MigrationPlan.entity';
import {
  buildSnapshot,
  rootTableNameOfDefinition,
  tablesOf,
} from './migration/MigrationSnapshot.rules';
import { pairRenamedTables, renameTableSql } from './migration/RenamedTables.rules';
import {
  columnType,
  createTableSql,
  dropColumnSql,
  keptDropSql,
  qualified,
  quoteIdentifier,
  sortIndexPlans,
} from './migration/TableDdl.rules';
import { planValueChecks } from './migration/ValueChecks.rules';

/**
 * Pure part of `content:generate`: turns the previous snapshot and the
 * current definitions into DDL. Every identifier comes from `planTables()`
 * (validated against `^[a-z][a-z0-9_]*$`) and is quoted; no request input
 * ever reaches this code. The pieces live in `./migration/`; this file plans
 * the diff and re-exports what callers import.
 */
export type {
  DefinitionSnapshot,
  DestructiveChange,
  DestructiveDecision,
  MigrationPlan,
  SnapshotEntry,
} from './migration/MigrationPlan.entity';
export { buildSnapshot, emptySnapshot, hashDefinition } from './migration/MigrationSnapshot.rules';
export {
  confirmsPlan,
  hasSqlStatements,
  renderMigrationSql,
} from './migration/MigrationRender.rules';
export { pairRenamedTables, type RenamedTable } from './migration/RenamedTables.rules';
export { columnType, quoteIdentifier } from './migration/TableDdl.rules';

function sameNames(a: readonly string[], b: readonly string[]): boolean {
  const left = [...a].sort();
  const right = [...b].sort();
  return left.length === right.length && left.every((name, index) => name === right[index]);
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
  const previousTableOf = (name: string) => previousTables.get(oldNameOf.get(name) ?? name);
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
    const before = previousTableOf(table.name);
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
      ...nextTables.filter((table) => previousTableOf(table.name) === undefined),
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
    valueChecks: planValueChecks(nextTables, previousTableOf),
    keepableTargets,
    renamedTables: renamedComments,
    changedSlugs,
    nextSnapshot,
  };
}

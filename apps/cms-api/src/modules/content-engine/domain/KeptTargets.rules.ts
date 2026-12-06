import { DESTRUCTIVE_CHANGE_KINDS, type DestructiveChangeKind } from './ContentEngine.constants';

/**
 * Columns and tables a schema save left in the database ("Delete from schema
 * only", CM-16). They are listed in `snapshot.json` as `kept`; a later
 * migration drops one when its name is reused or its parent table is dropped.
 * Pure and SQL free: `SqlGenerator.rules` turns the answer into statements.
 */

/** `target` is `<table>.<column>` or `<table>`; `parent` is the table a kept table's `parent_id` points to. */
export interface KeptTarget {
  target: string;
  parent?: string;
}

/** One `drop-kept` change; `ddl` is what drops it, none when a dropped parent table takes it along. */
export interface KeptDrop {
  target: string;
  description: string;
  ddl: { table: string; column?: string } | null;
}

export interface KeptPlanInput {
  previousKept: readonly KeptTarget[];
  /** Tables renamed with their data, by table name. */
  renamedTables: readonly { from: string; to: string }[];
  /** Live tables the plan drops. */
  droppedTables: readonly string[];
  /** Tables the plan creates or renames to. */
  createdTables: readonly string[];
  /** `<table>.<column>` of every column the plan adds. */
  addedColumns: readonly string[];
}

export interface KeptPlan {
  /** Kept tables children first, then kept columns. */
  drops: KeptDrop[];
  nextKept: KeptTarget[];
}

interface KeepablePlan {
  destructiveStatements: string[];
  destructiveChanges: readonly { kind: DestructiveChangeKind }[];
  keepableTargets: readonly KeptTarget[];
  nextSnapshot: { kept?: KeptTarget[] };
}

const SCHEMA_ONLY_KINDS: readonly DestructiveChangeKind[] = [
  DESTRUCTIVE_CHANGE_KINDS.DROP_COLUMN,
  DESTRUCTIVE_CHANGE_KINDS.DROP_TABLE,
];

function isColumnTarget(target: string): boolean {
  return target.includes('.');
}

function byTarget(a: KeptTarget, b: KeptTarget): number {
  return a.target < b.target ? -1 : a.target > b.target ? 1 : 0;
}

function carryRename(entry: KeptTarget, renamedTo: ReadonlyMap<string, string>): KeptTarget {
  if (isColumnTarget(entry.target)) {
    const [table = '', column = ''] = entry.target.split('.');
    return { target: `${renamedTo.get(table) ?? table}.${column}` };
  }
  const parent = entry.parent === undefined ? undefined : renamedTo.get(entry.parent);
  return parent === undefined ? entry : { ...entry, parent };
}

/** Kept tables the plan must drop: a reused name, or a parent chain that reaches a dropped table. */
function doomedKeptTables(
  keptTables: ReadonlyMap<string, KeptTarget>,
  gone: ReadonlySet<string>,
  created: ReadonlySet<string>,
): Set<string> {
  const doomed = new Set<string>();
  let grew = true;
  while (grew) {
    grew = false;
    for (const [name, { parent }] of keptTables) {
      if (doomed.has(name)) continue;
      const parentGoes = parent !== undefined && (gone.has(parent) || doomed.has(parent));
      if (created.has(name) || parentGoes) {
        doomed.add(name);
        grew = true;
      }
    }
  }
  return doomed;
}

function depthOf(name: string, keptTables: ReadonlyMap<string, KeptTarget>): number {
  let depth = 0;
  let parent = keptTables.get(name)?.parent;
  while (parent !== undefined && keptTables.has(parent)) {
    depth += 1;
    parent = keptTables.get(parent)?.parent;
  }
  return depth;
}

export function planKeptTargets(input: KeptPlanInput): KeptPlan {
  const renamedTo = new Map(input.renamedTables.map(({ from, to }) => [from, to]));
  const carried = input.previousKept.map((entry) => carryRename(entry, renamedTo));
  const gone = new Set(input.droppedTables);
  const created = new Set(input.createdTables);
  const added = new Set(input.addedColumns);

  const keptTables = new Map(
    carried.filter(({ target }) => !isColumnTarget(target)).map((entry) => [entry.target, entry]),
  );
  const doomedTables = doomedKeptTables(keptTables, gone, created);
  const tableDrops: KeptDrop[] = [...doomedTables]
    .sort((a, b) => depthOf(b, keptTables) - depthOf(a, keptTables) || (a < b ? -1 : 1))
    .map((table) => ({
      target: table,
      description: `Drop kept table ${table}`,
      ddl: { table },
    }));

  const columnDrops: KeptDrop[] = [];
  const doomedColumns = new Set<string>();
  for (const { target } of carried.filter((entry) => isColumnTarget(entry.target)).sort(byTarget)) {
    const [table = '', column = ''] = target.split('.');
    const takenWithTable = gone.has(table);
    if (!takenWithTable && !added.has(target)) continue;
    doomedColumns.add(target);
    columnDrops.push({
      target,
      description: `Drop kept column ${target}`,
      ddl: takenWithTable ? null : { table, column },
    });
  }

  const nextKept = carried
    .filter(({ target }) => !doomedTables.has(target) && !doomedColumns.has(target))
    .sort(byTarget);
  return { drops: [...tableDrops, ...columnDrops], nextKept };
}

/** `true` only when every change drops a column or table; a type change or a `drop-kept` cannot be kept. */
export function isSchemaOnlyAllowed(plan: Pick<KeepablePlan, 'destructiveChanges'>): boolean {
  return (
    plan.destructiveChanges.length > 0 &&
    plan.destructiveChanges.every(({ kind }) => SCHEMA_ONLY_KINDS.includes(kind))
  );
}

/** The plan with no dropping statement; each dropped column or table joins `nextSnapshot.kept`. */
export function keepDroppedTargets<P extends KeepablePlan>(plan: P): P {
  if (!isSchemaOnlyAllowed(plan)) {
    throw new Error(
      'This plan cannot be kept in the database: it holds a change that is not a drop',
    );
  }
  const kept = [...(plan.nextSnapshot.kept ?? []), ...plan.keepableTargets].sort(byTarget);
  return { ...plan, destructiveStatements: [], nextSnapshot: { ...plan.nextSnapshot, kept } };
}

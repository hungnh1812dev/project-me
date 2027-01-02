import {
  SNAPSHOT_FORMAT_VERSION,
  type DestructiveChangeKind,
  type DestructiveSaveAction,
} from '../ContentEngine.constants';
import type { ContentTypeDefinition } from '../DefinitionSchema.rules';
import type { KeptTarget } from '../KeptTargets.rules';
import type { ValueCheck } from './ValueChecks.rules';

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
  /** Checks of stored `enumeration` values, last in the file (CM-19); they change and delete nothing. */
  valueChecks: ValueCheck[];
  /** Entries `snapshot.kept` gains when the dropped columns and tables are kept instead of dropped. */
  keepableTargets: KeptTarget[];
  /** `<old> -> <new>` per table renamed with its data (not destructive). */
  renamedTables: string[];
  /** Slugs whose definition hash changed, appeared or disappeared. */
  changedSlugs: string[];
  /** The snapshot to store once this plan is written. */
  nextSnapshot: DefinitionSnapshot;
}

/** The owner's answer to a plan that deletes data (SB-22); `decidedOn` is `YYYY-MM-DD`. */
export interface DestructiveDecision {
  action: DestructiveSaveAction;
  targets: string[];
  decidedBy: number;
  decidedOn: string;
}

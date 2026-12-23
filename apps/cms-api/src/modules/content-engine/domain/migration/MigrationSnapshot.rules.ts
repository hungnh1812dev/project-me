import { createHash } from 'node:crypto';

import { HASH_ALGORITHM, SNAPSHOT_FORMAT_VERSION } from '../ContentEngine.constants';
import type { ContentTypeDefinition } from '../DefinitionSchema.rules';
import { planTables, type TablePlan } from '../Naming.rules';
import type { DefinitionSnapshot } from './MigrationPlan.entity';
import { sortIndexPlans } from './TableDdl.rules';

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

export function rootTableNameOfDefinition(definition: ContentTypeDefinition): string {
  const root = planTables(definition).find((table) => table.kind === 'root');
  if (root === undefined) throw new Error(`Content type "${definition.slug}" has no root table`);
  return root.name;
}

export function tablesOf(snapshot: DefinitionSnapshot): TablePlan[] {
  return Object.values(snapshot.contentTypes).flatMap((entry) => planTables(entry.definition));
}

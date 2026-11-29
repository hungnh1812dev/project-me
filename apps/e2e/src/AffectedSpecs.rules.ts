import { matchesGlob } from 'node:path';

import { CONFIG_RULES, IMPORT_RELATIONS, type ConfigScope } from './AffectedSpecs.constants.ts';

export interface ConfigRuleMatch {
  row: number;
  /** `own-app` is already resolved to the app folder of the path. */
  scope: Exclude<ConfigScope, 'own-app'>;
}

export interface ModuleRoot {
  app: string;
  pattern: string;
}

export interface GraphNode {
  id: string;
  source_file?: string;
}

export interface GraphLink {
  source: string;
  target: string;
  relation?: string;
}

export interface NodeLinkGraph {
  nodes: GraphNode[];
  links: GraphLink[];
}

const TAG_OPTION = /\{\s*tag:\s*\[([^\]]*)\]/g;
const TAG_LITERAL = /'(@[^']*)'/g;
const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---/;
const MODULES_LINE = /^modules:[ \t]*(.*)$/m;
export const APP_FOLDER = /^apps\/([^/]+)\//;

export function matchConfigRule(path: string): ConfigRuleMatch {
  for (const rule of CONFIG_RULES) {
    const glob = rule.globs.find((candidate) => matchesGlob(path, candidate));
    if (glob === undefined) continue;
    const scope =
      typeof rule.scope === 'object' && !Array.isArray(rule.scope)
        ? (rule.scope as Readonly<Record<string, ConfigScope>>)[glob]
        : (rule.scope as ConfigScope);
    if (scope === undefined) continue;
    if (scope === 'own-app') {
      return { row: rule.row, scope: [APP_FOLDER.exec(path)?.[1] ?? ''] };
    }
    return { row: rule.row, scope };
  }
  return { row: CONFIG_RULES.length, scope: 'full' };
}

export function parseSpecTags(source: string): string[][] {
  return [...source.matchAll(TAG_OPTION)].map((option) =>
    [...(option[1] ?? '').matchAll(TAG_LITERAL)].map((literal) => literal[1] ?? ''),
  );
}

export function parseModuleRoots(text: string): ModuleRoot[] {
  const roots: ModuleRoot[] = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const [app, pattern] = trimmed.split(/\s+/);
    if (app !== undefined && pattern !== undefined) roots.push({ app, pattern });
  }
  return roots;
}

export function parseFlowModules(flowMd: string): string[] {
  const frontMatter = FRONT_MATTER.exec(flowMd)?.[1] ?? '';
  const value = MODULES_LINE.exec(frontMatter)?.[1] ?? '';
  return value
    .split(',')
    .map((module) => module.trim())
    .filter((module) => module !== '');
}

/** Importers by imported file: `fileEdgesOf(graph).get(file)` holds the files that import `file`. */
export function fileEdgesOf(graph: NodeLinkGraph): Map<string, Set<string>> {
  const fileOfNode = new Map<string, string>();
  for (const node of graph.nodes) {
    if (node.source_file !== undefined) fileOfNode.set(node.id, node.source_file);
  }
  const importers = new Map<string, Set<string>>();
  for (const link of graph.links) {
    if (link.relation === undefined || !IMPORT_RELATIONS.has(link.relation)) continue;
    const importer = fileOfNode.get(link.source);
    const imported = fileOfNode.get(link.target);
    if (importer === undefined || imported === undefined || importer === imported) continue;
    const set = importers.get(imported) ?? new Set<string>();
    set.add(importer);
    importers.set(imported, set);
  }
  return importers;
}

export interface SpecEntry {
  /** Repo-root relative path. */
  path: string;
  tags: readonly string[];
}

export interface FlowEntry {
  name: string;
  /** Module folders from the flow's `FLOW.md` front matter. */
  modules: readonly string[];
}

export interface RepoMap {
  specs: readonly SpecEntry[];
  moduleRoots: readonly ModuleRoot[];
  flows: readonly FlowEntry[];
}

export type FileEdges = ReadonlyMap<string, ReadonlySet<string>>;

/** `app` is an app name, or `full` for the whole suite. */
export interface Widening {
  file: string;
  app: string;
  row: number;
}

export interface Reach {
  file: string;
  target: string;
  reason: string;
}

export interface RoundSummary {
  newFiles: number;
  newSpecs: number;
}

export interface Selection {
  base: string;
  f0Count: number;
  rounds: RoundSummary[];
  kind: 'empty' | 'full' | 'scoped';
  emptyReason: string;
  apps: string[];
  flows: string[];
  widenings: Widening[];
  reaches: Reach[];
  specs: string[];
  totalSpecs: number;
}

export interface SelectSpecsInput {
  base?: string;
  f0: readonly string[];
  rounds: readonly (readonly string[])[];
  edges: FileEdges;
  repoMap: RepoMap;
}

/**
 * Rounds of new importers (F1..Fn) from F0, one seen set for all, no depth limit.
 * `isEverySpecSelected` gets the rounds found so far (none first) and ends the walk when true.
 */
export function walkImporters(
  f0: readonly string[],
  edges: FileEdges,
  isEverySpecSelected: (rounds: readonly (readonly string[])[]) => boolean,
): string[][] {
  const rounds: string[][] = [];
  const seen = new Set(f0);
  let frontier = [...f0];
  while (frontier.length > 0 && !isEverySpecSelected(rounds)) {
    const found = new Set<string>();
    for (const file of frontier) {
      for (const importer of edges.get(file) ?? []) {
        if (!seen.has(importer)) found.add(importer);
      }
    }
    if (found.size === 0) break;
    frontier = [...found].sort();
    for (const file of frontier) seen.add(file);
    rounds.push(frontier);
  }
  return rounds;
}

// The command runs git, graphify and pnpm, never SQL: the restriction targets the smoke database client.
/* eslint-disable no-restricted-imports */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, matchesGlob } from 'node:path';

import {
  CMS_ADMIN,
  DEFAULT_BASE_BRANCH,
  E2E_APP,
  E2E_FOLDER,
  E2E_SPEC_GLOB,
  E2E_TESTS_FOLDER,
  FLOW_FILE_NAME,
  FLOWS_FOLDER,
  FULL_SCOPE,
  GRAPH_JSON_PATH,
  GRAPHIFY_BINARY,
  MODULE_ROOTS_PATH,
  SPEC_RUNNER_SCRIPT,
  WEB,
} from './AffectedSpecs.constants.ts';
import {
  APP_FOLDER,
  fileEdgesOf,
  matchConfigRule,
  parseFlowModules,
  parseModuleRoots,
  parseSpecTags,
  walkImporters,
  type FileEdges,
  type NodeLinkGraph,
  type RepoMap,
  type Selection,
  type Widening,
} from './AffectedSpecs.rules.ts';
import { formatSummary, selectSpecs } from './AffectedSpecs.selection.ts';

const ROOT_DIR = join(import.meta.dirname, '..', '..', '..');
const USAGE = 'usage: pnpm e2e:affected [--base <git ref>] [--list]';
const REPO_FOLDER_PREFIX = `${E2E_FOLDER}/`;
const ROW_GRAPH_MISSING = 13;

export interface CommandOptions {
  base?: string;
  isListOnly: boolean;
}

export function parseArgs(args: readonly string[]): CommandOptions {
  const options: CommandOptions = { isListOnly: false };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--list') options.isListOnly = true;
    else if (arg === '--base') {
      const value = args[index + 1];
      if (value === undefined || value.startsWith('--'))
        throw new Error(`--base needs a ref. ${USAGE}`);
      options.base = value;
      index += 1;
    } else throw new Error(`unknown option ${String(arg)}. ${USAGE}`);
  }
  return options;
}

function git(args: readonly string[]): string {
  const result = spawnSync('git', args, { cwd: ROOT_DIR, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr.trim()}`);
  return result.stdout;
}

function resolveBase(requested: string | undefined): string {
  const ref = requested ?? DEFAULT_BASE_BRANCH;
  const verified = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], {
    cwd: ROOT_DIR,
    encoding: 'utf8',
  });
  if (verified.status !== 0) throw new Error(`unknown base ref: ${ref}`);
  return requested === undefined ? git(['merge-base', 'HEAD', ref]).trim() : verified.stdout.trim();
}

/** Paths of `git diff --name-status -z`: every field after the status letters is a path. */
function pathsOfNameStatus(output: string): string[] {
  const fields = output.split('\0').filter((field) => field !== '');
  const paths: string[] = [];
  for (let index = 0; index < fields.length;) {
    const count = /^[RC]/.test(fields[index] ?? '') ? 2 : 1;
    paths.push(...fields.slice(index + 1, index + 1 + count));
    index += 1 + count;
  }
  return paths;
}

/** Paths of `git status --porcelain=v1 -z`: `XY path`, and for a rename the old path follows. */
function pathsOfPorcelain(output: string): string[] {
  const fields = output.split('\0').filter((field) => field !== '');
  const paths: string[] = [];
  for (let index = 0; index < fields.length; index += 1) {
    const entry = fields[index] ?? '';
    paths.push(entry.slice(3));
    if (/[RC]/.test(entry.slice(0, 2))) {
      index += 1;
      paths.push(fields[index] ?? '');
    }
  }
  return paths;
}

function changedFilesSince(base: string): string[] {
  const committed = pathsOfNameStatus(git(['diff', '--name-status', '-z', `${base}..HEAD`]));
  const worktree = pathsOfPorcelain(
    git(['status', '--porcelain=v1', '-z', '--untracked-files=all']),
  );
  return [...new Set([...committed, ...worktree])].filter((path) => path !== '').sort();
}

function readRepoMap(): RepoMap {
  const specs = readdirSync(join(ROOT_DIR, E2E_TESTS_FOLDER))
    .map((name) => `${E2E_TESTS_FOLDER}/${name}`)
    .filter((path) => matchesGlob(path, E2E_SPEC_GLOB))
    .sort()
    .map((path) => ({
      path,
      tags: parseSpecTags(readFileSync(join(ROOT_DIR, path), 'utf8')).flat(),
    }));
  const flows = readdirSync(join(ROOT_DIR, FLOWS_FOLDER), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      name: entry.name,
      modules: parseFlowModules(
        readFileSync(join(ROOT_DIR, FLOWS_FOLDER, entry.name, FLOW_FILE_NAME), 'utf8'),
      ),
    }));
  const moduleRoots = parseModuleRoots(readFileSync(join(ROOT_DIR, MODULE_ROOTS_PATH), 'utf8'));
  return { specs, moduleRoots, flows };
}

/** The import edges after a graph update, or the reason there is no graph. */
function readGraphEdges(): { edges: FileEdges } | { reason: string } {
  const update = spawnSync(GRAPHIFY_BINARY, ['update', '.'], { cwd: ROOT_DIR, stdio: 'ignore' });
  if (update.error !== undefined) return { reason: `${GRAPHIFY_BINARY} not available` };
  if (update.status !== 0) return { reason: `${GRAPHIFY_BINARY} update failed` };
  try {
    const graph = JSON.parse(
      readFileSync(join(ROOT_DIR, GRAPH_JSON_PATH), 'utf8'),
    ) as NodeLinkGraph;
    return { edges: fileEdgesOf(graph) };
  } catch {
    return { reason: `${GRAPH_JSON_PATH} unreadable` };
  }
}

/** The apps a changed file widens to when there is no graph; `full` for a file of no app. */
function appsOfFile(file: string): string[] {
  if (file.startsWith('packages/form-commons/')) return [CMS_ADMIN, WEB];
  const app = APP_FOLDER.exec(file)?.[1];
  return [app === undefined || app === E2E_APP ? FULL_SCOPE : app];
}

/** No graph, no walk: every spec of each app F0 touches (AE-4); the summary lists the reason. */
export function widenToTouchedApps(
  selection: Selection,
  f0: readonly string[],
  repoMap: RepoMap,
): Selection {
  if (selection.kind !== 'scoped') return selection;
  const isKnown = ({ file, app }: Widening) =>
    selection.widenings.some((known) => known.file === file && known.app === app);
  const widenings = f0
    .filter((file) => matchConfigRule(file).scope === 'walk')
    .flatMap((file) => appsOfFile(file).map((app) => ({ file, app, row: ROW_GRAPH_MISSING })))
    .filter((widening) => !isKnown(widening));
  if (widenings.some(({ app }) => app === FULL_SCOPE)) {
    return {
      ...selection,
      kind: 'full',
      specs: repoMap.specs.map((spec) => spec.path),
      widenings: [...selection.widenings, ...widenings],
    };
  }
  const apps = new Set([...selection.apps, ...widenings.map(({ app }) => app)]);
  const specs = repoMap.specs
    .filter(
      (spec) =>
        selection.specs.includes(spec.path) ||
        [...apps].some((app) => spec.tags.includes(`@${app}`)),
    )
    .map((spec) => spec.path);
  return {
    ...selection,
    apps: [...apps].sort(),
    specs,
    widenings: [...selection.widenings, ...widenings],
  };
}

function main(args: readonly string[]): number {
  const options = parseArgs(args);
  const base = resolveBase(options.base);
  const f0 = changedFilesSince(base);
  const repoMap = readRepoMap();
  const graph = readGraphEdges();
  const edges: FileEdges = 'edges' in graph ? graph.edges : new Map();
  const total = repoMap.specs.length;
  const rounds =
    'edges' in graph
      ? walkImporters(
          f0,
          edges,
          (found) => selectSpecs({ f0, rounds: found, edges, repoMap }).specs.length === total,
        )
      : [];
  const walked = selectSpecs({ base, f0, rounds, edges, repoMap });
  const selection = 'edges' in graph ? walked : widenToTouchedApps(walked, f0, repoMap);
  const summary = formatSummary(selection);
  console.log('reason' in graph ? `${summary}\nno graph walk: ${graph.reason}` : summary);

  const paths = selection.specs.map((path) => path.slice(REPO_FOLDER_PREFIX.length));
  if (options.isListOnly) {
    if (paths.length > 0) console.log(paths.join('\n'));
    return 0;
  }
  if (selection.kind === 'empty') return 0;
  const specArgs = selection.kind === 'full' ? [] : paths;
  const run = spawnSync('pnpm', [SPEC_RUNNER_SCRIPT, ...specArgs], {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
  return run.status ?? 1;
}

if (import.meta.filename === process.argv[1]) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
}

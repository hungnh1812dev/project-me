import { matchesGlob } from 'node:path';

import {
  CMS_ADMIN,
  CMS_API_CONSTANTS_GLOB,
  CMS_API_FOLDER,
  E2E_APP,
  E2E_SPEC_GLOB,
  FORM_COMMONS,
  FULL_SCOPE,
  GRAPHQL_MODULE,
  PUBLIC_CONSTANTS_MODULE,
  SUMMARY_MAX_LINES,
  WEB,
} from './AffectedSpecs.constants.ts';
import {
  APP_FOLDER,
  matchConfigRule,
  type FileEdges,
  type FlowEntry,
  type ModuleRoot,
  type Reach,
  type RepoMap,
  type Selection,
  type SelectSpecsInput,
  type Widening,
} from './AffectedSpecs.rules.ts';

const NONE_ROWS_REASON = 'every changed file takes a none row of the rule table';
const REACH_TARGETS = [CMS_ADMIN, WEB];
const ROW_UNPLACED = 13;

function moduleFolderOf(file: string, roots: readonly ModuleRoot[]): string | undefined {
  for (const { pattern } of roots) {
    if (!pattern.endsWith('/*')) {
      if (file.startsWith(`${pattern}/`)) return pattern;
      continue;
    }
    const parent = pattern.slice(0, -1);
    const [folder, ...rest] = file.slice(parent.length).split('/');
    if (file.startsWith(parent) && rest.length > 0) return `${parent}${folder ?? ''}`;
  }
  return undefined;
}

function appOf(file: string): string {
  const app = APP_FOLDER.exec(file)?.[1];
  if (app !== undefined) return app;
  return file.startsWith('packages/form-commons/') ? FORM_COMMONS : FULL_SCOPE;
}

function frontendAppOf(folder: string): string | undefined {
  const app = APP_FOLDER.exec(`${folder}/`)?.[1];
  return app !== undefined && REACH_TARGETS.includes(app) ? app : undefined;
}

class ScopeBuilder {
  readonly specs = new Set<string>();
  readonly apps = new Set<string>();
  readonly flows = new Set<string>();
  readonly widenings: Widening[] = [];
  readonly reaches: Reach[] = [];
  isFull = false;
  private readonly closures = new Map<string, Set<string>>();

  private readonly edges: FileEdges;
  private readonly repoMap: RepoMap;

  constructor(edges: FileEdges, repoMap: RepoMap) {
    this.edges = edges;
    this.repoMap = repoMap;
  }

  addChangedFile(file: string): void {
    const { row, scope } = matchConfigRule(file);
    if (scope === 'none') return;
    if (scope === 'full') return this.widen(file, FULL_SCOPE, row);
    if (scope !== 'walk') return scope.forEach((app) => this.widen(file, app, row));
    if (this.addPlacedFile(file) === false && !this.reachesPlacedFile(file)) this.widenToApp(file);
    this.addCmsApiReaches(file);
  }

  addWalkedFile(file: string): void {
    if (matchConfigRule(file).scope !== 'walk') return;
    this.addPlacedFile(file);
    this.addCmsApiReaches(file);
  }

  private widen(file: string, app: string, row: number): void {
    this.widenings.push({ file, app, row });
    if (app === FULL_SCOPE) {
      this.isFull = true;
      return;
    }
    this.apps.add(app);
    this.addSpecsTagged(app);
  }

  private widenToApp(file: string): void {
    const app = appOf(file);
    const apps = app === FORM_COMMONS ? REACH_TARGETS : [app];
    for (const name of apps) this.widen(file, name === E2E_APP ? FULL_SCOPE : name, ROW_UNPLACED);
  }

  private addSpecsTagged(name: string): void {
    for (const spec of this.repoMap.specs) {
      if (spec.tags.includes(`@${name}`)) this.specs.add(spec.path);
    }
  }

  private flowsNamingModuleOf(file: string): FlowEntry[] {
    const folder = moduleFolderOf(file, this.repoMap.moduleRoots);
    if (folder === undefined) return [];
    return this.repoMap.flows.filter((flow) => flow.modules.includes(folder));
  }

  private isPlaced(file: string): boolean {
    return matchesGlob(file, E2E_SPEC_GLOB) || this.flowsNamingModuleOf(file).length > 0;
  }

  private addPlacedFile(file: string): boolean {
    if (matchesGlob(file, E2E_SPEC_GLOB)) {
      if (this.repoMap.specs.some((spec) => spec.path === file)) this.specs.add(file);
      return true;
    }
    const flows = this.flowsNamingModuleOf(file);
    for (const flow of flows) {
      this.flows.add(flow.name);
      this.addSpecsTagged(flow.name);
    }
    return flows.length > 0;
  }

  /** The importers of `file`, transitively, with the file itself. */
  private closureOf(file: string): Set<string> {
    const cached = this.closures.get(file);
    if (cached !== undefined) return cached;
    const seen = new Set([file]);
    for (const current of seen) {
      for (const importer of this.edges.get(current) ?? []) seen.add(importer);
    }
    this.closures.set(file, seen);
    return seen;
  }

  private reachesPlacedFile(file: string): boolean {
    return [...this.closureOf(file)].some((reached) => reached !== file && this.isPlaced(reached));
  }

  private reachesFolder(file: string, folder: string): boolean {
    return [...this.closureOf(file)].some((reached) => reached.startsWith(`${folder}/`));
  }

  private addReach(file: string, target: string, reason: string): void {
    if (!this.reaches.some((r) => r.file === file && r.target === target && r.reason === reason)) {
      this.reaches.push({ file, target, reason });
    }
  }

  private addCmsApiReaches(file: string): void {
    if (!file.startsWith(CMS_API_FOLDER)) return;
    for (const flow of this.flowsNamingModuleOf(file)) {
      for (const folder of flow.modules) {
        const target = frontendAppOf(folder);
        if (target === undefined) continue;
        this.addReach(file, target, `flow ${flow.name}`);
        this.addSpecsTagged(flow.name);
      }
    }
    if (
      matchesGlob(file, CMS_API_CONSTANTS_GLOB) &&
      this.reachesFolder(file, PUBLIC_CONSTANTS_MODULE)
    ) {
      for (const target of REACH_TARGETS) {
        this.addReach(file, target, 'mirrored constants');
        this.addSpecsTagged(target);
      }
    }
    if (this.reachesFolder(file, GRAPHQL_MODULE)) {
      this.addReach(file, WEB, 'graphql schema');
      this.addSpecsTagged(WEB);
    }
  }
}

/** AE-6 rules 1 to 5 and the AE-10 reaches over F0 and the walk rounds. */
export function selectSpecs({
  base = '',
  f0,
  rounds,
  edges,
  repoMap,
}: SelectSpecsInput): Selection {
  const scope = new ScopeBuilder(edges, repoMap);
  const isEmpty = f0.length > 0 && f0.every((file) => matchConfigRule(file).scope === 'none');
  for (const file of f0) scope.addChangedFile(file);
  const roundSummaries = rounds.map((files) => {
    const before = scope.specs.size;
    for (const file of files) scope.addWalkedFile(file);
    return { newFiles: files.length, newSpecs: scope.specs.size - before };
  });
  const isFull = scope.isFull || f0.length === 0;
  const kind = isEmpty ? 'empty' : isFull ? 'full' : 'scoped';
  const specs = repoMap.specs
    .map((spec) => spec.path)
    .filter((path) => isFull || scope.specs.has(path));
  return {
    base,
    f0Count: f0.length,
    rounds: roundSummaries,
    kind,
    emptyReason: isEmpty ? NONE_ROWS_REASON : '',
    apps: [...scope.apps].sort(),
    flows: [...scope.flows].sort(),
    widenings: scope.widenings,
    reaches: scope.reaches,
    specs: kind === 'empty' ? [] : specs,
    totalSpecs: repoMap.specs.length,
  };
}

function scopeLine(selection: Selection): string {
  if (selection.kind === 'empty') return `scope empty: ${selection.emptyReason}`;
  if (selection.kind === 'full') return 'scope: full';
  const parts = [];
  if (selection.apps.length > 0) parts.push(`apps ${selection.apps.join(', ')}`);
  if (selection.flows.length > 0) parts.push(`flows ${selection.flows.join(', ')}`);
  return `scope: ${parts.join('; ')}`;
}

/** At most SUMMARY_MAX_LINES lines; widenings and reaches past the room fold into `+<n> more`. */
export function formatSummary(selection: Selection): string {
  const head = [`base ${selection.base}`, `F0: ${selection.f0Count} files`];
  const roundLines = selection.rounds.map(
    (round, index) => `F${index + 1}: ${round.newFiles} files, ${round.newSpecs} specs`,
  );
  const details = [
    ...selection.widenings.map(
      ({ file, app, row }) =>
        `${file} -> ${app === FULL_SCOPE ? FULL_SCOPE : `app ${app}`} (rule ${row})`,
    ),
    ...selection.reaches.map(({ file, target, reason }) => `${file} -> ${target} (${reason})`),
  ];
  const tail = [`specs ${selection.specs.length} of ${selection.totalSpecs}`];
  const fixed = [...head, ...roundLines, scopeLine(selection), ...tail];
  if (selection.kind === 'empty') return [...head, scopeLine(selection)].join('\n');
  const room = Math.max(SUMMARY_MAX_LINES - fixed.length, 1);
  const shown =
    details.length <= room
      ? details
      : [...details.slice(0, room - 1), `+${details.length - room + 1} more`];
  return [...head, ...roundLines, scopeLine(selection), ...shown, ...tail].join('\n');
}

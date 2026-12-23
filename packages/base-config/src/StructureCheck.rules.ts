import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

export const MAX_FILE_LINES = 300;
export const MIN_FILE_LINES = 30;
export const MAX_FILES_PER_FOLDER = 12;

export type RuleId =
  'import-cycle' | 'duplicate-export' | 'oversized-file' | 'tiny-file' | 'crowded-folder';
export const RULE_IDS: readonly RuleId[] = [
  'import-cycle',
  'duplicate-export',
  'oversized-file',
  'tiny-file',
  'crowded-folder',
];

export interface BaselineEntry {
  rule: RuleId;
  path: string;
  symbol?: string;
  why?: string;
}

export interface StructureConfig {
  sourceRoots: string[];
  frameworkNames: string[];
  ignore: string[];
  countedFixtureFolders: string[];
  debt: BaselineEntry[];
  accepted: BaselineEntry[];
}

export interface Violation {
  rule: RuleId;
  path: string;
  symbol?: string;
  measure: string;
  fix: string;
}

const FIXES: Record<RuleId, string> = {
  'import-cycle': 'move the shared part into one owner both sides import, so imports run one way',
  'duplicate-export': 'keep one owner and import it through its index.ts',
  'oversized-file': 'split by use case (one file per use case or entry point)',
  'tiny-file': 'merge it into its nearest neighbour in the layer',
  'crowded-folder': 'group the files into use-case sub-folders',
};

const SOURCE_FILE = /\.(?:ts|tsx|mts|cts)$/;
const SKIPPED_FOLDERS = new Set(['node_modules', '.git']);
const RESOLVE_SUFFIXES = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];
const COMPONENT_FILE = /^[A-Z][A-Za-z0-9]*\.tsx$/;
const EXPORT_DECLARATION =
  /^export\s+(?:declare\s+)?(?:default\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?|const|class|enum)\s+(\w+)/gm;
const EXPORT_LIST = /^export\s*\{([^}]*)\}\s*(from\b)?/gm;
const IMPORT_FROM = /(?:^|\n)\s*(?:import|export)\s+(type\s+)?[^;'"]*?\bfrom\s*['"]([^'"]+)['"]/g;
const IMPORT_SIDE_EFFECT = /(?:^|\n)\s*import\s*['"]([^'"]+)['"]/g;

type FileKind = 'source' | 'fixture' | 'ignored';

interface ScannedFile {
  path: string;
  kind: FileKind;
  text: string;
  lines: number;
}

export function findViolations(packageRoot: string, config: StructureConfig): Violation[] {
  const files = scanFiles(packageRoot, config);
  const plain = files.filter((file) => file.kind === 'source');
  return [
    ...findCycles(packageRoot, plain),
    ...findDuplicateExports(plain, config),
    ...plain
      .filter((file) => file.lines > MAX_FILE_LINES)
      .map((file) =>
        violation('oversized-file', file.path, `${file.lines} lines (limit ${MAX_FILE_LINES})`),
      ),
    ...findTinyFiles(files, config),
    ...findCrowdedFolders(files),
  ];
}

function violation(rule: RuleId, path: string, measure: string, symbol?: string): Violation {
  return { rule, path, measure, fix: FIXES[rule], ...(symbol === undefined ? {} : { symbol }) };
}

function classify(path: string, config: StructureConfig): FileKind {
  const name = basename(path);
  if (!SOURCE_FILE.test(name) || name.endsWith('.d.ts')) return 'ignored';
  if (/\.(?:test|spec|mock)\./.test(name)) return 'ignored';
  if (/\.fixture\./.test(name))
    return isIgnored(path, config.countedFixtureFolders) ? 'fixture' : 'ignored';
  return 'source';
}

function isIgnored(path: string, ignore: string[]): boolean {
  const segments = path.split('/');
  return ignore.some((entry) =>
    entry.includes('/') ? path === entry || path.startsWith(`${entry}/`) : segments.includes(entry),
  );
}

function scanFiles(packageRoot: string, config: StructureConfig): ScannedFile[] {
  const found: ScannedFile[] = [];
  const walk = (folder: string) => {
    for (const entry of readdirSync(join(packageRoot, folder), { withFileTypes: true })) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (SKIPPED_FOLDERS.has(entry.name) || isIgnored(path, config.ignore)) continue;
      if (entry.isDirectory()) walk(path);
      else {
        const kind = classify(path, config);
        if (kind === 'ignored') continue;
        const text = readFileSync(join(packageRoot, path), 'utf8');
        found.push({ path, kind, text, lines: text.replace(/\n$/, '').split('\n').length });
      }
    }
  };
  for (const root of config.sourceRoots) if (existsSync(join(packageRoot, root))) walk(root);
  return found.toSorted((a, b) => a.path.localeCompare(b.path));
}

function isFrameworkFile(path: string, config: StructureConfig): boolean {
  const name = basename(path);
  return (
    config.frameworkNames.includes(name) ||
    config.frameworkNames.includes(name.replace(SOURCE_FILE, ''))
  );
}

function findTinyFiles(files: ScannedFile[], config: StructureConfig): Violation[] {
  const isExempt = (path: string) => {
    const name = basename(path);
    return (
      /^index\.tsx?$/.test(name) ||
      /\.(?:module|setup)\.tsx?$/.test(name) ||
      COMPONENT_FILE.test(name) ||
      isFrameworkFile(path, config)
    );
  };
  return files
    .filter((file) => file.lines < MIN_FILE_LINES && !isExempt(file.path))
    .map((file) =>
      violation('tiny-file', file.path, `${file.lines} lines (minimum ${MIN_FILE_LINES})`),
    );
}

function findCrowdedFolders(files: ScannedFile[]): Violation[] {
  const counts = new Map<string, number>();
  for (const file of files)
    counts.set(dirname(file.path), (counts.get(dirname(file.path)) ?? 0) + 1);
  return [...counts]
    .filter(([, count]) => count > MAX_FILES_PER_FOLDER)
    .map(([folder, count]) =>
      violation('crowded-folder', folder, `${count} files (limit ${MAX_FILES_PER_FOLDER})`),
    );
}

function exportedNames(text: string): string[] {
  const names = [...text.matchAll(EXPORT_DECLARATION)].map((match) => match[1] as string);
  for (const match of text.matchAll(EXPORT_LIST)) {
    if (match[2]) continue;
    for (const item of (match[1] as string).split(',')) {
      const part = item.trim();
      if (part && !part.startsWith('type ')) names.push(part.split(/\s+as\s+/).pop() as string);
    }
  }
  return names;
}

function findDuplicateExports(files: ScannedFile[], config: StructureConfig): Violation[] {
  const owners = new Map<string, Set<string>>();
  for (const file of files) {
    for (const name of exportedNames(file.text)) {
      if (config.frameworkNames.includes(name)) continue;
      owners.set(name, (owners.get(name) ?? new Set()).add(file.path));
    }
  }
  return [...owners]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .filter(([, paths]) => paths.size > 1)
    .map(([name, paths]) => {
      const sorted = [...paths].toSorted();
      return violation(
        'duplicate-export',
        sorted[0] as string,
        `exported from ${sorted.join(', ')}`,
        name,
      );
    });
}

function stripJsonComments(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const char = text[i] as string;
    if (char === '"') {
      let end = i + 1;
      while (text[end] !== '"') end += text[end] === '\\' ? 2 : 1;
      out += text.slice(i, end + 1);
      i = end;
    } else if (char === '/' && text[i + 1] === '/') while (i < text.length && text[i] !== '\n') i++;
    else if (char === '/' && text[i + 1] === '*') i = text.indexOf('*/', i + 2) + 1;
    else out += char;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

interface PathAliases {
  baseDir: string;
  paths: Record<string, string[]>;
}

function readPathAliases(tsconfigPath: string): PathAliases | undefined {
  if (!existsSync(tsconfigPath)) return undefined;
  const config = JSON.parse(stripJsonComments(readFileSync(tsconfigPath, 'utf8'))) as {
    extends?: string;
    compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> };
  };
  const folder = dirname(tsconfigPath);
  const parent = config.extends?.startsWith('.')
    ? readPathAliases(
        resolve(
          folder,
          config.extends.endsWith('.json') ? config.extends : `${config.extends}.json`,
        ),
      )
    : undefined;
  const options = config.compilerOptions ?? {};
  const baseDir =
    options.baseUrl === undefined
      ? options.paths
        ? folder
        : parent?.baseDir
      : resolve(folder, options.baseUrl);
  const paths = options.paths ?? parent?.paths;
  return baseDir && paths ? { baseDir, paths } : undefined;
}

function aliasTargets(specifier: string, aliases: PathAliases): string[] {
  const targets: string[] = [];
  for (const [pattern, replacements] of Object.entries(aliases.paths)) {
    const star = pattern.indexOf('*');
    if (
      star < 0
        ? specifier !== pattern
        : !specifier.startsWith(pattern.slice(0, star)) ||
          !specifier.endsWith(pattern.slice(star + 1))
    )
      continue;
    const captured =
      star < 0 ? '' : specifier.slice(star, specifier.length - (pattern.length - star - 1));
    for (const replacement of replacements)
      targets.push(resolve(aliases.baseDir, replacement.replace('*', captured)));
  }
  return targets;
}

function importSpecifiers(text: string): string[] {
  const specifiers = [...text.matchAll(IMPORT_FROM)]
    .filter((match) => !match[1])
    .map((match) => match[2] as string);
  return [
    ...specifiers,
    ...[...text.matchAll(IMPORT_SIDE_EFFECT)].map((match) => match[1] as string),
  ];
}

function findCycles(packageRoot: string, files: ScannedFile[]): Violation[] {
  const aliases = readPathAliases(join(packageRoot, 'tsconfig.json'));
  const byAbsolute = new Map(files.map((file) => [resolve(packageRoot, file.path), file.path]));
  const lookup = (base: string): string | undefined => {
    const stripped = base.replace(/\.[cm]?js$/, '');
    for (const candidate of [base, stripped]) {
      for (const suffix of RESOLVE_SUFFIXES)
        if (byAbsolute.has(candidate + suffix)) return byAbsolute.get(candidate + suffix);
    }
    return undefined;
  };
  const edges = new Map<string, string[]>();
  for (const file of files) {
    const from = resolve(packageRoot, file.path);
    const targets = importSpecifiers(file.text).flatMap((specifier) => {
      const bases = specifier.startsWith('.')
        ? [resolve(dirname(from), specifier)]
        : aliases
          ? aliasTargets(specifier, aliases)
          : [];
      return bases.map(lookup).filter((target): target is string => target !== undefined);
    });
    edges.set(file.path, [...new Set(targets)].toSorted());
  }
  return stronglyConnected(edges).map((group) => {
    const order = cycleThrough(group[0] as string, new Set(group), edges);
    return violation('import-cycle', order[0] as string, `${order.join(' -> ')} -> ${order[0]}`);
  });
}

function stronglyConnected(edges: Map<string, string[]>): string[][] {
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const groups: string[][] = [];
  const visit = (node: string) => {
    index.set(node, index.size);
    low.set(node, index.get(node) as number);
    stack.push(node);
    onStack.add(node);
    for (const next of edges.get(node) ?? []) {
      if (!index.has(next)) {
        visit(next);
        low.set(node, Math.min(low.get(node) as number, low.get(next) as number));
      } else if (onStack.has(next))
        low.set(node, Math.min(low.get(node) as number, index.get(next) as number));
    }
    if (low.get(node) !== index.get(node)) return;
    const group: string[] = [];
    let member: string;
    do {
      member = stack.pop() as string;
      onStack.delete(member);
      group.push(member);
    } while (member !== node);
    if (group.length > 1 || (edges.get(node) ?? []).includes(node)) groups.push(group.toSorted());
  };
  for (const node of [...edges.keys()].toSorted()) if (!index.has(node)) visit(node);
  return groups.toSorted((a, b) => (a[0] as string).localeCompare(b[0] as string));
}

function cycleThrough(start: string, members: Set<string>, edges: Map<string, string[]>): string[] {
  const seen = new Set<string>();
  const walk = (node: string, path: string[]): string[] | undefined => {
    for (const next of edges.get(node) ?? []) {
      if (next === start) return path;
      if (!members.has(next) || seen.has(next)) continue;
      seen.add(next);
      const found = walk(next, [...path, next]);
      if (found) return found;
    }
    return undefined;
  };
  return walk(start, [start]) ?? [start];
}

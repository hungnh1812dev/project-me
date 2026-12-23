#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  findViolations,
  RULE_IDS,
  type BaselineEntry,
  type StructureConfig,
  type Violation,
} from './StructureCheck.rules.ts';

export const STRUCTURE_CONFIG_FILE = 'structure-check.json';
const DEFAULT_SOURCE_ROOTS = ['src'];
const DEFAULT_IGNORE = ['dist', '.next'];
const DEFAULT_COUNTED_FIXTURE_FOLDERS = ['test'];
const USAGE =
  'usage: StructureCheck.command <package root> | --all <repo root> | --init <package root>';

export interface PackageResult {
  lines: string[];
  summary: string;
  failed: boolean;
}

type Write = (line: string) => void;

const entryKey = (entry: { rule: string; path: string; symbol?: string | undefined }) =>
  `${entry.rule}|${entry.path}|${entry.symbol ?? ''}`;
const entryText = (
  entry: { rule: string; path: string; symbol?: string | undefined },
  label: string,
) => `${entry.rule} ${label}${entry.path}${entry.symbol === undefined ? '' : ` ${entry.symbol}`}`;

function readConfig(packageRoot: string): StructureConfig {
  const raw = JSON.parse(
    readFileSync(join(packageRoot, STRUCTURE_CONFIG_FILE), 'utf8'),
  ) as Partial<StructureConfig>;
  return {
    sourceRoots: raw.sourceRoots ?? DEFAULT_SOURCE_ROOTS,
    frameworkNames: raw.frameworkNames ?? [],
    ignore: raw.ignore ?? [],
    countedFixtureFolders: raw.countedFixtureFolders ?? DEFAULT_COUNTED_FIXTURE_FOLDERS,
    debt: raw.debt ?? [],
    accepted: raw.accepted ?? [],
  };
}

function baselineErrors(config: StructureConfig, label: string): string[] {
  const errors: string[] = [];
  for (const entry of [...config.debt, ...config.accepted]) {
    if (!RULE_IDS.includes(entry.rule))
      errors.push(
        `${label}${STRUCTURE_CONFIG_FILE}: unknown rule "${entry.rule}" for ${entry.path}`,
      );
  }
  for (const entry of config.accepted) {
    if (!entry.why?.trim()) errors.push(`${entryText(entry, label)}: accepted entry without why`);
  }
  return errors;
}

export function checkPackage(packageRoot: string, label = ''): PackageResult {
  const name = label || packageRoot;
  if (!existsSync(join(packageRoot, STRUCTURE_CONFIG_FILE))) {
    return { lines: [], summary: `${name}: missing ${STRUCTURE_CONFIG_FILE}`, failed: true };
  }
  const prefix = label ? `${label}/` : '';
  const config = readConfig(packageRoot);
  const errors = baselineErrors(config, prefix);
  const violations = findViolations(packageRoot, config);
  const debtKeys = new Set(config.debt.map(entryKey));
  const acceptedKeys = new Set(config.accepted.map(entryKey));
  const found = new Set(violations.map(entryKey));
  const fresh = violations.filter(
    (item) => !debtKeys.has(entryKey(item)) && !acceptedKeys.has(entryKey(item)),
  );
  const stale = config.debt.filter((entry) => !found.has(entryKey(entry)));
  const lines = [
    ...errors,
    ...fresh.map((item: Violation) => `${entryText(item, prefix)}: ${item.measure} - ${item.fix}`),
    ...stale.map(
      (entry: BaselineEntry) => `${entryText(entry, prefix)}: stale debt: delete the entry`,
    ),
  ];
  const debtCount = violations.filter((item) => debtKeys.has(entryKey(item))).length;
  const acceptedCount = violations.filter((item) => acceptedKeys.has(entryKey(item))).length;
  const summary = `${name}: new ${fresh.length}, stale ${stale.length}, debt ${debtCount}, accepted ${acceptedCount}`;
  return { lines, summary, failed: lines.length > 0 };
}

function workspaceFolders(repoRoot: string): string[] {
  const manifest = readFileSync(join(repoRoot, 'pnpm-workspace.yaml'), 'utf8');
  const patterns = [...manifest.matchAll(/^\s*-\s*['"]?([\w./-]+)\/\*['"]?\s*$/gm)].map(
    (match) => match[1] as string,
  );
  return patterns.flatMap((parent) =>
    readdirSync(join(repoRoot, parent), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `${parent}/${entry.name}`),
  );
}

function isGitIgnored(repoRoot: string, folder: string): boolean {
  try {
    execFileSync('git', ['check-ignore', '-q', folder], { cwd: repoRoot, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function checkAll(repoRoot: string): PackageResult[] {
  return workspaceFolders(repoRoot)
    .filter(
      (folder) =>
        existsSync(join(repoRoot, folder, 'package.json')) &&
        existsSync(join(repoRoot, folder, 'src')),
    )
    .filter((folder) => !isGitIgnored(repoRoot, folder))
    .toSorted()
    .map((folder) => checkPackage(join(repoRoot, folder), folder));
}

function initPackage(packageRoot: string): string {
  const target = join(packageRoot, STRUCTURE_CONFIG_FILE);
  if (existsSync(target))
    throw new Error(`${target} already exists: refusing to overwrite the baseline`);
  const base: StructureConfig = {
    sourceRoots: DEFAULT_SOURCE_ROOTS,
    frameworkNames: [],
    ignore: DEFAULT_IGNORE,
    countedFixtureFolders: DEFAULT_COUNTED_FIXTURE_FOLDERS,
    debt: [],
    accepted: [],
  };
  const debt = findViolations(packageRoot, base).map(({ rule, path, symbol }) => ({
    rule,
    path,
    ...(symbol === undefined ? {} : { symbol }),
  }));
  writeFileSync(target, `${JSON.stringify({ ...base, debt }, null, 2)}\n`);
  return `${target}: wrote ${debt.length} debt entries`;
}

export function runStructureCheck(args: string[], write: Write): number {
  const [first, second] = args;
  try {
    if (first === '--init' && second) return (write(initPackage(resolve(second))), 0);
    const results =
      first === '--all' && second
        ? checkAll(resolve(second))
        : first && !first.startsWith('--')
          ? [checkPackage(resolve(first))]
          : undefined;
    if (!results) return (write(USAGE), 1);
    for (const result of results) {
      result.lines.forEach(write);
      write(result.summary);
    }
    return results.some((result) => result.failed) ? 1 : 0;
  } catch (error) {
    write(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = runStructureCheck(process.argv.slice(2), (line) => console.log(line));
}

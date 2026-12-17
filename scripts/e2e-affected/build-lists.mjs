#!/usr/bin/env node
// Builds the affected-e2e lists under apps/e2e/affected/ from the repo itself:
//   modules.json      module -> its tracked files and its flows (from docs/modules/MODULES.md)
//   flow-modules.json flow -> its level-1 modules (front matter `modules:` of docs/flows/<flow>/FLOW.md)
//   module-deps.json  module -> modules it imports (`uses`) and modules that import it (`usedBy`)
// The e2e-to-flow list (spec-flows.json) is written by hand and is not touched here.
// Read-only apart from the output files. Exit 1 when the sources disagree.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, 'apps/e2e/affected');
const SOURCE = /\.(ts|tsx|mjs|cjs|js)$/;
// Test files do not ship: an import from a test does not make the importer affected.
const TEST_FILE = /\.(spec|test)\.[mc]?[jt]sx?$|\/test\//;
const errors = [];

const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const sorted = (obj) =>
  Object.fromEntries(Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)));

function parseModules() {
  const rows = [];
  let app = '';
  for (const line of read('docs/modules/MODULES.md').split('\n')) {
    const heading = /^## (.+)$/.exec(line);
    if (heading) {
      app = heading[1].trim();
      continue;
    }
    const row = /^\| ([^|]+?) \| `([^`]+)` \| `([^`]+)` \| (\w+) \| ([^|]*) \|/.exec(line);
    if (!row) continue;
    const flows = [...row[5].matchAll(/\[`([a-z0-9-]+)`\]/g)].map((m) => m[1]);
    rows.push({ name: row[1].trim(), folder: row[2], doc: row[3], status: row[4], app, flows });
  }
  return rows;
}

function parseFlowModules() {
  const flows = {};
  for (const flow of readdirSync(join(ROOT, 'docs/flows')).sort()) {
    const path = `docs/flows/${flow}/FLOW.md`;
    if (!existsSync(join(ROOT, path))) continue;
    const frontMatter = /^---\n([\s\S]*?)\n---/.exec(read(path))?.[1] ?? '';
    const value = /^modules:[ \t]*(.*(?:\n[ \t]+\S.*)*)/m.exec(frontMatter)?.[1] ?? '';
    flows[flow] = value
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return flows;
}

const modules = parseModules();
const folders = modules.map((m) => m.folder).sort((a, b) => b.length - a.length);
const owner = (file) => folders.find((f) => file === f || file.startsWith(`${f}/`));

const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n')
  .filter((file) => file && existsSync(join(ROOT, file))); // deleted files stay listed by git until committed

// Flow -> module lists, checked against the module index.
const flowModules = parseFlowModules();
for (const [flow, mods] of Object.entries(flowModules)) {
  for (const mod of mods) {
    if (!folders.includes(mod)) errors.push(`flow ${flow}: module "${mod}" is not in MODULES.md`);
  }
}
const flowsOf = {};
for (const [flow, mods] of Object.entries(flowModules)) {
  for (const mod of mods) (flowsOf[mod] ??= []).push(flow);
}

// Import graph between modules (relative imports, the tsconfig path aliases and @abyss/form-commons).
const aliases = [];
for (const dir of ['apps/cms-admin', 'apps/web', 'apps/e2e', 'packages/form-commons']) {
  const tsconfig = join(ROOT, dir, 'tsconfig.json');
  if (!existsSync(tsconfig)) continue;
  const json = JSON.parse(readFileSync(tsconfig, 'utf8').replace(/\/\/.*$/gm, ''));
  for (const [key, [target]] of Object.entries(json.compilerOptions?.paths ?? {})) {
    aliases.push({
      prefix: key.replace(/\*$/, ''),
      target: posix.normalize(posix.join(dir, target.replace(/\*$/, ''))),
      dir,
    });
  }
}
aliases.sort((a, b) => b.prefix.length - a.prefix.length);

// Returns the repo path a specifier points at, or null for packages outside the repo.
function resolveSpecifier(file, spec) {
  if (spec.startsWith('.')) return posix.normalize(posix.join(posix.dirname(file), spec));
  if (spec === '@abyss/form-commons' || spec.startsWith('@abyss/form-commons/')) {
    const rest = spec.slice('@abyss/form-commons'.length).replace(/^\//, '');
    return posix.join('packages/form-commons/src', rest);
  }
  const appDir = aliases.find((a) => file.startsWith(`${a.dir}/`))?.dir;
  for (const a of aliases) {
    if (a.dir === appDir && spec.startsWith(a.prefix)) {
      return posix.join(a.target, spec.slice(a.prefix.length));
    }
  }
  return null;
}

// Runtime imports only: `import type` and `export type` leave no code behind.
function specifiers(source) {
  const found = [];
  const re =
    /(?:import|export)(\s+type)?\s[^'"]*?from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const m of source.matchAll(re)) {
    if (m[1]) continue;
    found.push(m[2] ?? m[3] ?? m[4]);
  }
  return found;
}

const uses = {};
const unowned = [];
for (const file of tracked) {
  if (!SOURCE.test(file) || TEST_FILE.test(file)) continue;
  const from = owner(file);
  if (!from) {
    unowned.push(file);
    continue;
  }
  const source = readFileSync(join(ROOT, file), 'utf8');
  for (const spec of specifiers(source)) {
    const target = resolveSpecifier(file, spec);
    if (!target) continue;
    const to = owner(target);
    if (!to || to === from) continue;
    (uses[from] ??= new Set()).add(to);
  }
}

const usedBy = {};
for (const [from, targets] of Object.entries(uses)) {
  for (const to of targets) (usedBy[to] ??= new Set()).add(from);
}

// Files of each module (tracked files; the module owns the most specific folder).
// File-level graph for files outside any module too (shell code, app roots):
// file -> files that import it, and external package -> files that import it.
const trackedSet = new Set(tracked);
function toTrackedFile(path) {
  for (const candidate of [
    path,
    `${path}.ts`,
    `${path}.tsx`,
    `${path}.js`,
    `${path}.mjs`,
    `${path}/index.ts`,
    `${path}/index.tsx`,
  ]) {
    if (trackedSet.has(candidate)) return candidate;
  }
  return null;
}
const importersOf = {};
const packageUsers = {};
for (const file of tracked) {
  if (!SOURCE.test(file) || TEST_FILE.test(file)) continue;
  const source = readFileSync(join(ROOT, file), 'utf8');
  for (const spec of specifiers(source)) {
    if (spec.startsWith('.')) {
      const target = toTrackedFile(resolveSpecifier(file, spec));
      if (target && target !== file) (importersOf[target] ??= new Set()).add(file);
      continue;
    }
    const target = resolveSpecifier(file, spec);
    if (target) {
      const resolved = toTrackedFile(target);
      if (resolved && resolved !== file) (importersOf[resolved] ??= new Set()).add(file);
      if (spec.startsWith('@abyss/')) {
        const pkg = spec.split('/').slice(0, 2).join('/');
        (packageUsers[pkg] ??= new Set()).add(file);
      }
      continue;
    }
    const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
    (packageUsers[name] ??= new Set()).add(file);
  }
}
const sortedSets = (obj) =>
  Object.fromEntries(
    Object.entries(obj)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => [k, [...v].sort()]),
  );

const filesOf = {};
for (const file of tracked) {
  const mod = owner(file);
  if (mod) (filesOf[mod] ??= []).push(file);
}

const modulesOut = modules.map((m) => ({
  module: m.folder,
  name: m.name,
  app: m.app,
  doc: m.doc,
  status: m.status,
  flows: [...new Set([...m.flows, ...(flowsOf[m.folder] ?? [])])].sort(),
  files: (filesOf[m.folder] ?? []).sort(),
}));

const depsOut = {};
for (const m of folders) {
  depsOut[m] = {
    uses: [...(uses[m] ?? [])].sort(),
    usedBy: [...(usedBy[m] ?? [])].sort(),
  };
}

mkdirSync(OUT, { recursive: true });
const write = (name, data) => writeFileSync(join(OUT, name), `${JSON.stringify(data, null, 2)}\n`);
write('modules.json', modulesOut);
write('flow-modules.json', sorted(flowModules));
write('module-deps.json', sorted(depsOut));
write('file-importers.json', sortedSets(importersOf));
write('package-users.json', sortedSets(packageUsers));

const unownedSource = unowned.filter(
  (f) => !f.startsWith('docs/') && !f.startsWith('.agent-state/'),
);
console.log(
  `modules: ${modules.length} · flows: ${Object.keys(flowModules).length} · tracked source files without a module: ${unownedSource.length}`,
);
if (unownedSource.length) console.log(`  e.g. ${unownedSource.slice(0, 8).join(', ')}`);
console.log(`wrote ${relative(ROOT, OUT)}/{modules.json,flow-modules.json,module-deps.json}`);
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}

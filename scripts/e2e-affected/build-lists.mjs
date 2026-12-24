#!/usr/bin/env node
// Builds the affected-e2e lists under apps/e2e/affected/ from the repo itself:
//   modules.json      module -> its tracked files and its flows (from docs/modules/MODULES.md)
//   flow-modules.json flow -> its level-1 modules (front matter `modules:` of docs/flows/<flow>/FLOW.md)
//   module-deps.json  module -> modules it imports (`uses`) and modules that import it (`usedBy`)
// The e2e-to-flow list (spec-flows.json) is written by hand and is not touched here.
// Read-only apart from the output files. Exit 1 when the sources disagree.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runtimeImportTargets, runtimePackageNames } from './source-imports.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, 'apps/e2e/affected');
const SOURCE = /\.(ts|tsx|mjs|cjs|js)$/;
// Test files do not ship: an import from a test does not make the importer affected.
const TEST_FILE =
  /\.(spec|test)\.[mc]?[jt]sx?$|\/test\/|^(?!apps\/e2e\/).*\.fixture\.[mc]?[jt]sx?$/;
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
const trackedSet = new Set(tracked);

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
  for (const target of runtimeImportTargets(file, source, trackedSet)) {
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
const importersOf = {};
const packageUsers = {};
for (const file of tracked) {
  if (!SOURCE.test(file) || TEST_FILE.test(file)) continue;
  const source = readFileSync(join(ROOT, file), 'utf8');
  for (const target of runtimeImportTargets(file, source, trackedSet)) {
    if (target !== file) (importersOf[target] ??= new Set()).add(file);
  }
  for (const name of runtimePackageNames(file, source))
    (packageUsers[name] ??= new Set()).add(file);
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

// Locale files (configs/locales/en/<Screen>.ts) sit outside every module folder. A screen belongs
// to each module whose code reads it: `useScreenText('<screen>')` or `ScreenText<'<screen>'>` or
// `loadScreenText('<screen>')` in the module's files, or the module of a view whose `textScreens`
// lists it in Views.registry.ts. A screen read by no module stays unowned.
const LOCALE_INDEX = 'apps/cms-admin/src/config/locales/index.ts';
const REGISTRY = 'apps/cms-admin/src/views/Views.registry.ts';
const screenConsumers = {};
const addConsumer = (screen, mod) => (screenConsumers[screen] ??= new Set()).add(mod);

for (const file of tracked) {
  const mod = owner(file);
  if (!mod || !SOURCE.test(file) || TEST_FILE.test(file)) continue;
  const source = readFileSync(join(ROOT, file), 'utf8');
  for (const m of source.matchAll(
    /(?:useScreenText|loadScreenText)\(\s*'(\w+)'|ScreenText<\s*'(\w+)'/g,
  )) {
    addConsumer(m[1] ?? m[2], mod);
  }
}

if (existsSync(join(ROOT, REGISTRY))) {
  const registry = read(REGISTRY);
  const importedAs = new Map();
  for (const m of registry.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'([^']+)'/g)) {
    const target = runtimeImportTargets(REGISTRY, `import '${m[2]}'`, trackedSet)[0];
    if (!target) continue;
    for (const name of m[1]
      .split(',')
      .map((n) => n.trim())
      .filter(Boolean)) {
      importedAs.set(name, target);
    }
  }
  let entries = 0;
  for (const m of registry.matchAll(/Component:\s*(\w+)[^{}]*?textScreens:\s*\[([^\]]*)\]/g)) {
    entries += 1;
    const mod = importedAs.get(m[1]) && owner(importedAs.get(m[1]));
    if (!mod) {
      errors.push(`Views.registry: the component ${m[1]} is in no module`);
      continue;
    }
    for (const s of m[2].matchAll(/'(\w+)'/g)) addConsumer(s[1], mod);
  }
  const declared = registry.match(/textScreens:/g)?.length ?? 0;
  if (entries !== declared) {
    errors.push(
      `Views.registry: ${declared - entries} textScreens entry(ies) not read; fix the pattern`,
    );
  }
}

const localeFiles = {};
if (existsSync(join(ROOT, LOCALE_INDEX))) {
  for (const m of read(LOCALE_INDEX).matchAll(/(\w+):\s*\(\)\s*=>\s*import\('\.\/en\/(\w+)'\)/g)) {
    localeFiles[m[1]] = `apps/cms-admin/src/config/locales/en/${m[2]}.ts`;
  }
}
for (const [screen, file] of Object.entries(localeFiles)) {
  if (!tracked.includes(file))
    errors.push(`locale file ${file} of screen ${screen} is not tracked`);
  for (const mod of [...(screenConsumers[screen] ?? [])].sort()) (filesOf[mod] ??= []).push(file);
}
const screenFilesOwned = new Set(
  Object.entries(localeFiles)
    .filter(([screen]) => screenConsumers[screen]?.size)
    .map(([, file]) => file),
);

// Shared code outside every module folder (API clients, constants, helpers) belongs to each module
// it reaches through its importers: it is listed in that module's `files`, so the module's flows
// cover it. A file that reaches no module is app shell code (App.tsx, layouts, routes) and stays
// outside; the selector sends it to the shell specs.
const reachedModules = (file) => {
  const found = new Set();
  const seen = new Set([file]);
  const queue = [file];
  while (queue.length) {
    const current = queue.shift();
    for (const importer of importersOf[current] ?? []) {
      if (seen.has(importer)) continue;
      seen.add(importer);
      const mod = owner(importer);
      if (mod) found.add(mod);
      else queue.push(importer);
    }
  }
  return found;
};
const reachedFilesOwned = new Set();
for (const file of unowned) {
  if (!SOURCE.test(file) || TEST_FILE.test(file) || screenFilesOwned.has(file)) continue;
  const mods = [...reachedModules(file)].sort();
  if (!mods.length) continue;
  reachedFilesOwned.add(file);
  for (const mod of mods) (filesOf[mod] ??= []).push(file);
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
  (f) =>
    !f.startsWith('docs/') &&
    !f.startsWith('.agent-state/') &&
    !screenFilesOwned.has(f) &&
    !reachedFilesOwned.has(f),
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

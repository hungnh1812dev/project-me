#!/usr/bin/env node
// Picks the e2e specs a change can affect and writes them to apps/e2e/affected/selected.txt.
//
// Each changed file is classified in this order:
//   1. an answer already stored in apps/e2e/affected/answers.json
//   2. a spec file itself                                  -> that spec
//   3. e2e fixtures and runner config                       -> full suite
//   4. a file in a module (MODULES.md)                      -> the module (no flow: its own spec, or none if answered noE2e; else full)
//   5. a package manifest (package.json)                    -> the packages whose version changed -> their users
//   6. a config file of a package (config-packages.json)    -> that package's users (full if nothing imports it)
//   7. any other source file                                -> walk up the importers until a module is reached
//   8. nothing reached and the file is under apps/<app>/ or packages/  -> that app's shell (admin-shell / web-shell)
//   9. otherwise                                            -> unknown: full suite, listed for the user to answer
// Modules that import a selected module are affected too (transitive, module-deps usedBy).
//
// Usage: node scripts/e2e-affected/select.mjs [--base <git ref>] [--files a,b,c] [--run]
//   With --base (or --files) the selection is trusted: changed files are the commits since <ref>
//   that still exist, and each source file selects the specs that ran it (spec-source-files.json).
//   default: files changed in the working tree and untracked files, against HEAD
//   --base  : files changed between <ref> and the working tree (a phase base); also the base for manifest diffs
//   --files : use this comma-separated list of repo paths instead of git
//   --run   : run `playwright test` on the selected specs (needs a running stack; not run by default)
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const E2E = join(ROOT, 'apps/e2e');
const DATA = join(E2E, 'affected');
const SHELLS = new Set(['admin-shell', 'web-shell']);
const IGNORED = /^(docs\/|\.agent-state\/)|\.md$/;
const SOURCE = /\.(ts|tsx|mjs|cjs|js)$/;
const TEST_FILE =
  /\.(spec|test)\.[mc]?[jt]sx?$|\/test\/|^(?!apps\/e2e\/).*\.fixture\.[mc]?[jt]sx?$/;
const MAX_WALK = 2000;

const load = (name) => JSON.parse(readFileSync(join(DATA, name), 'utf8'));
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const BASE = option('--base');

const modules = load('modules.json');
const flowModules = load('flow-modules.json');
const deps = load('module-deps.json');
const specFlows = load('spec-flows.json');
const importersOf = load('file-importers.json');
const packageUsers = load('package-users.json');
const configPackages = load('config-packages.json');
const answersPath = join(DATA, 'answers.json');
const answers = existsSync(answersPath) ? load('answers.json') : {};
delete specFlows._comment;
delete configPackages._comment;
const channels = load('hidden-channels.json').channels;

const errors = [];
const onDisk = readdirSync(join(E2E, 'tests')).filter((f) => f.endsWith('.e2e.spec.ts'));
// Other spec files under tests/ (e.g. Constants.contract.spec.ts, which reads a published file and runs
// without a browser). Answers may select them, so they are known specs too.
const contractSpecs = readdirSync(join(E2E, 'tests')).filter(
  (f) => f.endsWith('.spec.ts') && !f.endsWith('.e2e.spec.ts'),
);
for (const [file, answer] of Object.entries(answers))
  for (const spec of answer.specs ?? [])
    if (!onDisk.includes(spec) && !contractSpecs.includes(spec))
      errors.push(`answers.json: ${file} names spec ${spec}, which is not in apps/e2e/tests`);
for (const spec of onDisk)
  if (!specFlows[spec]) errors.push(`spec ${spec} has no flow in spec-flows.json`);
for (const spec of Object.keys(specFlows)) {
  if (!onDisk.includes(spec))
    errors.push(`spec-flows.json names ${spec}, which is not in apps/e2e/tests`);
  for (const flow of specFlows[spec]) {
    if (flow.startsWith('module:')) {
      if (!modules.some((m) => m.module === flow.slice('module:'.length)))
        errors.push(`spec ${spec} names unknown module ${flow}`);
    } else if (!flowModules[flow] && !SHELLS.has(flow)) {
      errors.push(`spec ${spec} names unknown flow ${flow}`);
    }
  }
}
// hidden-channels.json: every participant exists, every flow is known, and a file that uses the
// literal key of a channel is listed as one of its participants.
const CHANNEL_KINDS = new Set(['storage-key', 'broadcast-channel', 'graphql-field', 'env-var']);
const channelIds = new Set();
for (const channel of channels) {
  if (channelIds.has(channel.id)) errors.push(`channel ${channel.id} is listed twice`);
  channelIds.add(channel.id);
  if (!CHANNEL_KINDS.has(channel.kind))
    errors.push(`channel ${channel.id} has unknown kind ${channel.kind}`);
  if (channel.participants.length < 2)
    errors.push(`channel ${channel.id} needs at least two participants`);
  for (const file of channel.participants)
    if (!existsSync(join(ROOT, file)))
      errors.push(`channel ${channel.id} names ${file}, which does not exist`);
  for (const flow of channel.flows)
    if (!flowModules[flow] && !SHELLS.has(flow))
      errors.push(`channel ${channel.id} names unknown flow ${flow}`);
  if (!channel.full && channel.flows.length === 0)
    errors.push(`channel ${channel.id} has no flow and is not full`);
  for (const spec of channel.specs ?? [])
    if (!onDisk.includes(spec))
      errors.push(`channel ${channel.id} names spec ${spec}, which is not in apps/e2e/tests`);
}
const keyedChannels = channels.filter((channel) => channel.key);
if (keyedChannels.length) {
  const sourceFiles = execFileSync('git', ['ls-files', 'apps', 'packages'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter((file) => SOURCE.test(file) && !TEST_FILE.test(file));
  for (const file of sourceFiles) {
    const text = readFileSync(join(ROOT, file), 'utf8');
    for (const channel of keyedChannels)
      if (!channel.participants.includes(file) && text.includes(channel.key))
        errors.push(
          `${file} uses the key of channel ${channel.id} but is not listed in hidden-channels.json`,
        );
  }
}
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}

const folders = modules.map((m) => m.module).sort((a, b) => b.length - a.length);
// A file in a module folder belongs to that folder's module. A file outside every folder (a locale
// file, see build-lists.mjs) belongs to every module that lists it in its `files`.
const folderOf = (file) => folders.find((f) => file === f || file.startsWith(`${f}/`));
const listedOwners = new Map();
for (const m of modules) {
  for (const file of m.files ?? []) {
    if (folderOf(file)) continue;
    listedOwners.set(file, [...(listedOwners.get(file) ?? []), m.module]);
  }
}
const modulesOf = (file) => {
  const folder = folderOf(file);
  return folder ? [folder] : (listedOwners.get(file) ?? []);
};
const byFolder = Object.fromEntries(modules.map((m) => [m.module, m]));

function changedFiles() {
  if (option('--files')) return option('--files').split(',').filter(Boolean);
  if (BASE) {
    // The phase: the commits since its base that still exist (deleted files are not run).
    return execFileSync('git', ['diff', '--name-only', '--diff-filter=d', `${BASE}...HEAD`], {
      cwd: ROOT,
      encoding: 'utf8',
    })
      .split('\n')
      .filter(Boolean);
  }
  const git = (...a) =>
    execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  const files = BASE ? git('diff', '--name-only', BASE) : git('diff', '--name-only', 'HEAD');
  return [...new Set([...files, ...git('ls-files', '--others', '--exclude-standard')])];
}

// Text of a file at the base (or HEAD); null when it did not exist there.
function oldText(file) {
  try {
    return execFileSync('git', ['show', `${BASE ?? 'HEAD'}:${file}`], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return null;
  }
}

const DEP_SECTIONS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];
function declaredVersions(text) {
  const json = JSON.parse(text);
  const out = {};
  for (const section of DEP_SECTIONS) Object.assign(out, json[section] ?? {});
  return out;
}

// Packages whose declared version changed in a package.json (added, removed or re-pinned).
function changedPackages(file) {
  const before = oldText(file);
  const after = existsSync(join(ROOT, file)) ? readFileSync(join(ROOT, file), 'utf8') : null;
  const a = before ? declaredVersions(before) : {};
  const b = after ? declaredVersions(after) : {};
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((name) => a[name] !== b[name]);
}

const acc = {
  modules: new Set(),
  shells: new Set(),
  specs: new Set(),
  full: false,
  unknown: [],
  unmeasured: [],
  reasons: [],
};
const seen = new Set();

// A module with no flow runs its own spec, named in spec-flows.json as `module:<path>`. A module
// answered `noE2e` in answers.json (key `module:<path>`) has no e2e spec by design. Any other
// module with no flow is unknown, so it runs the full suite.
function useModule(mod, file) {
  if (byFolder[mod].flows.length) {
    acc.modules.add(mod);
    return;
  }
  const own = Object.keys(specFlows).filter((spec) => specFlows[spec].includes(`module:${mod}`));
  if (own.length) {
    for (const spec of own) acc.specs.add(spec);
    acc.reasons.push(`${file}: module ${mod} has no flow; its own spec ${own.join(', ')}`);
    return;
  }
  const noE2e = answers[`module:${mod}`];
  if (noE2e?.noE2e) {
    acc.reasons.push(
      `${file}: module ${mod} has no e2e spec by design (${noE2e.note ?? 'answered'})`,
    );
    return;
  }
  acc.full = true;
  acc.reasons.push(`${file}: module ${mod} has no flow and no own spec -> full suite`);
}

// Config files (eslint.config.mjs, vite.config.ts, ...) are tooling, not app code.
function isConfigFile(file) {
  const name = basename(file);
  return Object.keys(configPackages).some((key) => name === key || name.startsWith(`${key}.`));
}

// Files that use a package, leaving out the config file that names it (a config is not app code).
function useUsersOf(packageName, origin, configFile = null) {
  const users = (packageUsers[packageName] ?? []).filter(
    (user) => user !== configFile && !isConfigFile(user),
  );
  if (!users.length) {
    acc.full = true;
    acc.reasons.push(
      `${origin}: package ${packageName} is not imported by any file (tooling) -> full suite`,
    );
    return;
  }
  acc.reasons.push(`${origin}: package ${packageName} -> ${users.length} importing files`);
  for (const user of users) classify(user, `via ${packageName}`);
}

function applyAnswer(file, answer) {
  if (answer.full) acc.full = true;
  for (const mod of answer.modules ?? []) useModule(mod, file);
  for (const spec of answer.specs ?? []) acc.specs.add(spec);
  for (const shell of answer.shells ?? []) acc.shells.add(shell);
  acc.reasons.push(`${file}: answered earlier (answers.json)`);
}

// Walks up the importers from a file until modules are found; returns the modules reached.
function walkUp(file) {
  const found = new Set();
  const visited = new Set([file]);
  const queue = [file];
  while (queue.length && visited.size < MAX_WALK) {
    const current = queue.shift();
    for (const importer of importersOf[current] ?? []) {
      if (visited.has(importer)) continue;
      visited.add(importer);
      const mods = modulesOf(importer);
      if (mods.length) for (const mod of mods) found.add(mod);
      else queue.push(importer);
    }
  }
  return found;
}

function classify(file, origin = null) {
  if (seen.has(file)) return;
  seen.add(file);
  const label = origin ? `${file} (${origin})` : file;

  if (answers[file]) return applyAnswer(file, answers[file]);
  if (IGNORED.test(file)) return;
  if (file.startsWith('apps/e2e/tests/')) {
    const spec = file.slice('apps/e2e/tests/'.length);
    if (spec.endsWith('.e2e.spec.ts')) acc.specs.add(spec);
    return;
  }
  if (/^apps\/e2e\/(src\/|playwright\.config|package\.json|tsconfig)/.test(file)) {
    acc.full = true;
    acc.reasons.push(`${label}: e2e fixture or runner config -> full suite`);
    return;
  }
  if (TEST_FILE.test(file) && !file.startsWith('apps/e2e/')) return; // unit tests do not run in the e2e suite

  const mods = modulesOf(file);
  if (mods.length) {
    for (const mod of mods) useModule(mod, label);
    return;
  }

  const name = basename(file);
  if (name === 'package.json') {
    const changed = changedPackages(file);
    if (!changed.length) {
      acc.unknown.push({ file, why: 'package.json changed without a dependency change' });
      return;
    }
    for (const pkg of changed) useUsersOf(pkg, label);
    return;
  }
  const configKey = Object.keys(configPackages).find(
    (key) => name === key || name.startsWith(`${key}.`),
  );
  if (configKey) {
    acc.reasons.push(`${label}: config of ${configPackages[configKey]}`);
    return useUsersOf(configPackages[configKey], label, file);
  }

  if (SOURCE.test(file)) {
    const reached = walkUp(file);
    if (reached.size) {
      acc.reasons.push(
        `${label}: not in a module, reached ${[...reached].join(', ')} through its importers`,
      );
      for (const mod of reached) useModule(mod, label);
      return;
    }
  }

  const shell = file.startsWith('apps/cms-admin/')
    ? 'admin-shell'
    : file.startsWith('apps/web/')
      ? 'web-shell'
      : file.startsWith('packages/form-commons/')
        ? null
        : undefined;
  if (shell !== undefined) {
    if (shell) acc.shells.add(shell);
    else {
      acc.shells.add('admin-shell');
      acc.shells.add('web-shell');
    }
    acc.reasons.push(
      `${label}: shared app code outside the modules -> ${shell ?? 'admin-shell and web-shell'}`,
    );
    return;
  }
  acc.unknown.push({ file, why: 'no module, importer or package found' });
}

const ANSWERED = (file) => Object.hasOwn(answers, file);
const changed = changedFiles();
const TRUSTED = Boolean(BASE || option('--files'));
// Trusted: a changed source file selects the specs that ran it in spec-source-files.json. A source
// file the map does not know (new, or in noSpec) is not trusted: it runs the full suite unless an
// answer covers it. Non-source files keep the classification below.
const trustedSpecs = new Set();
const trustedMap = TRUSTED ? load('spec-source-files.json') : null;
const specsRunning = new Map();
if (TRUSTED) {
  for (const [spec, files] of Object.entries(trustedMap)) {
    if (spec.startsWith('_') || spec === 'noSpec' || !Array.isArray(files)) continue;
    for (const file of files) specsRunning.set(file, [...(specsRunning.get(file) ?? []), spec]);
  }
}
for (const file of changed) {
  if (!TRUSTED || !SOURCE.test(file) || TEST_FILE.test(file)) {
    classify(file);
    continue;
  }
  const specs = specsRunning.get(file);
  if (specs) {
    for (const spec of specs) trustedSpecs.add(spec);
    acc.reasons.push(`${file}: spec-source-files.json -> ${specs.length} spec(s)`);
  } else if (ANSWERED(file)) {
    classify(file);
  } else {
    acc.unmeasured.push(file);
  }
}

// A hidden channel: a changed participant selects the other source participants (not e2e code,
// which its specs reach through their own flows) and the channel's flows.
const channelFlows = new Set();
for (const channel of channels) {
  const touched = channel.participants.filter((file) => changed.includes(file));
  if (!touched.length) continue;
  if (channel.full) {
    acc.full = true;
    acc.reasons.push(`${touched[0]}: hidden channel ${channel.id} -> full suite`);
    continue;
  }
  // Trusted mode takes the specs from spec-source-files.json and the channel's own specs, not its flows.
  if (!TRUSTED) for (const flow of channel.flows) channelFlows.add(flow);
  for (const spec of channel.specs ?? []) acc.specs.add(spec);
  for (const file of channel.participants) {
    if (TRUSTED || changed.includes(file) || !SOURCE.test(file) || file.startsWith('apps/e2e/'))
      continue;
    classify(file, `hidden channel ${channel.id}`);
  }
  acc.reasons.push(
    `${touched[0]}: hidden channel ${channel.id} -> flows ${channel.flows.join(', ') || '-'}`,
  );
}

// Modules that import a selected module are affected too (transitive).
const closure = new Set(acc.modules);
const queue = [...acc.modules];
while (queue.length) {
  const current = queue.shift();
  for (const user of deps[current]?.usedBy ?? []) {
    if (!closure.has(user)) {
      closure.add(user);
      queue.push(user);
    }
  }
}

const flows = new Set();
for (const mod of closure) for (const flow of byFolder[mod].flows) flows.add(flow);
for (const shell of acc.shells) flows.add(shell);
for (const flow of channelFlows) flows.add(flow);

const specs = new Set([...acc.specs, ...trustedSpecs]);
if (acc.full || acc.unknown.length) for (const spec of onDisk) specs.add(spec);
else
  for (const [spec, names] of Object.entries(specFlows)) {
    if (names.some((flow) => flows.has(flow))) specs.add(spec);
  }

// A source file the coverage map does not know: nothing is selected until someone answers it in
// answers.json (specs, full, or ignore). The run stops here and writes no selection.
if (acc.unmeasured.length && !flag('--json')) {
  console.log(
    'UNMEASURED source files: not in spec-source-files.json. Answer each in apps/e2e/affected/answers.json, then run again:',
  );
  for (const file of acc.unmeasured) console.log(`  ${file}`);
  process.exit(2);
}

const selected = [...specs].sort().map((s) => `tests/${s}`);
// --json: the machine form for build-spec-source.mjs. Writes nothing; full means every spec runs.
if (flag('--json')) {
  const full = acc.full || acc.unknown.length > 0;
  console.log(JSON.stringify({ specs: full ? onDisk.sort() : [...specs].sort(), full }));
  process.exit(0);
}
writeFileSync(join(DATA, 'selected.txt'), `${selected.join('\n')}\n`);

console.log(`modules selected: ${[...acc.modules].sort().join(', ') || '-'}`);
console.log(`modules affected (incl. importers): ${[...closure].sort().join(', ') || '-'}`);
console.log(`shells: ${[...acc.shells].join(', ') || '-'}`);
console.log(`flows: ${[...flows].sort().join(', ') || '-'}`);
for (const reason of acc.reasons) console.log(`  ${reason}`);
if (acc.unknown.length) {
  console.log(
    'UNKNOWN files (full suite until answered; add an entry to apps/e2e/affected/answers.json):',
  );
  for (const u of acc.unknown) console.log(`  ${u.file}: ${u.why}`);
}
console.log(
  `specs selected: ${selected.length} of ${onDisk.length}${acc.full ? ' (full suite)' : ''}`,
);
console.log('list: apps/e2e/affected/selected.txt');

if (flag('--run')) {
  if (!selected.length) {
    console.log('nothing to run');
    process.exit(0);
  }
  // Through scripts/e2e-spec.sh: it loads the kept stack's env and runs from apps/e2e.
  const result = spawnSync('bash', ['scripts/e2e-spec.sh', ...selected], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  process.exit(result.status ?? 1);
}

// The runtime imports of a source file, as repo paths. One owner for the affected-e2e lists
// (build-lists.mjs) and the coverage map (scripts/e2e-coverage/spec-source.mjs, map-check.mjs).
// Runtime only: `import type` and `export type` leave no code behind; `export ... from` and
// `import()` count; packages outside the repo are left out.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FORM_COMMONS = '@abyss/form-commons';
const FORM_COMMONS_SOURCE = 'packages/form-commons/src';
const ALIAS_PROJECTS = ['apps/cms-admin', 'apps/web', 'apps/e2e', 'packages/form-commons'];
const EXTENSION_ORDER = ['', '.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.tsx'];
const IMPORT_PATTERN =
  /(?:import|export)(\s+type)?\s[^'"]*?from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

// The tsconfig `paths` of each project, longest prefix first.
const aliases = [];
for (const dir of ALIAS_PROJECTS) {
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

const runtimeSpecifiers = (source) =>
  [...source.matchAll(IMPORT_PATTERN)].filter((m) => !m[1]).map((m) => m[2] ?? m[3] ?? m[4]);

// The repo path a specifier points at, or null for a package outside the repo.
function resolveSpecifier(file, specifier) {
  if (specifier.startsWith('.')) return posix.normalize(posix.join(posix.dirname(file), specifier));
  if (specifier === FORM_COMMONS || specifier.startsWith(`${FORM_COMMONS}/`)) {
    const rest = specifier.slice(FORM_COMMONS.length).replace(/^\//, '');
    return posix.join(FORM_COMMONS_SOURCE, rest);
  }
  const appDir = aliases.find((a) => file.startsWith(`${a.dir}/`))?.dir;
  for (const a of aliases) {
    if (a.dir === appDir && specifier.startsWith(a.prefix)) {
      return posix.join(a.target, specifier.slice(a.prefix.length));
    }
  }
  return null;
}

const toTrackedFile = (path, trackedFiles) =>
  EXTENSION_ORDER.map((suffix) => `${path}${suffix}`).find((candidate) =>
    trackedFiles.has(candidate),
  ) ?? null;

// trackedFiles: a Set of repo paths. Returns the tracked files the runtime imports of `file` reach.
export function runtimeImportTargets(file, source, trackedFiles) {
  const targets = [];
  for (const specifier of runtimeSpecifiers(source)) {
    const path = resolveSpecifier(file, specifier);
    const target = path && toTrackedFile(path, trackedFiles);
    if (target) targets.push(target);
  }
  return targets;
}

// The packages a file imports at runtime: a package outside the repo by name, and an @abyss package
// of the repo by its scoped name (the lists of build-lists.mjs: package -> files that import it).
export function runtimePackageNames(file, source) {
  const names = [];
  for (const specifier of runtimeSpecifiers(source)) {
    if (specifier.startsWith('.')) continue;
    const inRepo = resolveSpecifier(file, specifier) !== null;
    if (inRepo && !specifier.startsWith('@abyss/')) continue;
    const scoped = specifier.startsWith('@');
    names.push(
      specifier
        .split('/')
        .slice(0, scoped ? 2 : 1)
        .join('/'),
    );
  }
  return names;
}

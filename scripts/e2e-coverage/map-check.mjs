// The map check of spec-source.mjs (AE-25, AE-26): sorts each file that differs from the coverage map
// into its kind, prints one line per file and the run set a coverage run needs. Writes nothing.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { runtimeImportTargets } from '../e2e-affected/source-imports.mjs';

const SPEC_FILE = /\.e2e\.spec\.ts$/;
const BASELINE_VERSIONS_MAX = 200;
const JUDGE_HINT = 'judge it in spec-declared-files.json or answers.json';
export const PLANNER_JUDGEMENT_MIN_SPECS = 35;
const EVERY_SPEC = 'every spec (ask the user)';

const readJson = (path, fallback) =>
  existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback;
const without = (list, others) => list.filter((item) => !others.includes(item));

// paths: { root, map, declared, answers, testsDir } (repo-relative except root).
export function checkMap({ root, paths, sourceFiles, hashOf, extraSpecs }) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  const stored = readJson(join(root, paths.map), null);
  if (!stored?._fileHashes) {
    console.error(`${paths.map} has no _fileHashes: run the build first.`);
    return 1;
  }
  const declared = readJson(join(root, paths.declared), {});
  const answers = readJson(join(root, paths.answers), {});
  const sourceSet = new Set(sourceFiles);
  const specsOf = new Map();
  for (const [spec, files] of Object.entries(stored)) {
    if (spec.startsWith('_') || spec === 'noSpec' || !Array.isArray(files)) continue;
    for (const file of files) specsOf.set(file, [...(specsOf.get(file) ?? []), spec]);
  }
  const declaredSpecsOf = (file) =>
    Object.entries(declared)
      .filter(([spec, files]) => !spec.startsWith('_') && files.includes(file))
      .map(([spec]) => spec);
  const targetsOf = (file, source) =>
    [...new Set(runtimeImportTargets(file, source, sourceSet))].sort();

  const baselineTargets = (file) => {
    if (stored._fileImports?.[file]) return stored._fileImports[file];
    const versions = git('log', '--format=%H', `-${BASELINE_VERSIONS_MAX}`, '--', file)
      .split('\n')
      .filter(Boolean);
    for (const version of versions) {
      let source;
      try {
        source = git('show', `${version}:${file}`);
      } catch {
        continue;
      }
      if (createHash('sha256').update(source).digest('hex') === stored._fileHashes[file]) {
        return targetsOf(file, source);
      }
    }
    return [];
  };

  const sortChangedFile = (file) => {
    const current = targetsOf(file, readFileSync(join(root, file), 'utf8'));
    const before = baselineTargets(file);
    const gained = without(current, before);
    if (!gained.length) {
      return without(before, current).length
        ? { kind: 'fewer-imports', reason: 'lost import targets only (the map keeps them)' }
        : { kind: 'logic-only', reason: 'same runtime imports' };
    }
    const runners = specsOf.get(file) ?? [];
    const related = new Set();
    for (const target of gained) {
      const missing = runners.filter((spec) => !stored[spec].includes(target));
      if (!missing.length) continue;
      const named = declaredSpecsOf(target);
      for (const spec of named.length ? named : missing) related.add(spec);
    }
    return related.size
      ? {
          kind: 'imports',
          specs: [...related].sort(),
          gained: [...gained].sort(),
          reason: `gained ${gained.join(', ')}`,
        }
      : { kind: 'logic-only', reason: 'gained imports are listed under every spec that runs it' };
  };

  const sortNewFile = (file) => {
    const answer = answers[file];
    if (answer?.full) return { kind: 'new', full: true, reason: 'answered full' };
    if (answer?.ignore) return { kind: 'new', reason: 'ignored in answers.json: no run' };
    const specs = [...new Set([...declaredSpecsOf(file), ...(answer?.specs ?? [])])].sort();
    return specs.length ? { kind: 'new', specs } : { kind: 'unjudged', reason: JUDGE_HINT };
  };

  const changedSpecsSinceMap = () => {
    const mapCommit = git('log', '-1', '--format=%H', '--', paths.map).trim();
    const changed = mapCommit
      ? git('diff', '--name-only', mapCommit, '--', paths.testsDir).split('\n')
      : [];
    const untracked = git('ls-files', '--others', '--exclude-standard', '--', paths.testsDir).split(
      '\n',
    );
    return new Set([...changed, ...untracked].filter(Boolean));
  };

  const results = [];
  for (const file of sourceFiles) {
    if (!(file in stored._fileHashes)) results.push({ file, ...sortNewFile(file) });
    else if (stored._fileHashes[file] !== hashOf(file))
      results.push({ file, ...sortChangedFile(file) });
  }
  for (const file of Object.keys(stored._fileHashes)) {
    if (!sourceSet.has(file) && !file.startsWith(`${paths.testsDir}/`)) {
      results.push({
        file,
        kind: 'removed',
        reason: 'deleted (the selection grows, never shrinks)',
      });
    }
  }
  const specFiles = readdirSync(join(root, paths.testsDir)).filter((name) => SPEC_FILE.test(name));
  const specsChangedInGit = specFiles.some(
    (name) => !(`${paths.testsDir}/${name}` in stored._fileHashes),
  )
    ? changedSpecsSinceMap()
    : new Set();
  for (const name of specFiles) {
    const file = `${paths.testsDir}/${name}`;
    const knownHash = stored._fileHashes[file];
    const isChanged = knownHash ? knownHash !== hashOf(file) : specsChangedInGit.has(file);
    if (isChanged) results.push({ file, kind: 'spec', specs: [name] });
  }

  for (const { file, kind, specs, reason } of results) {
    console.log(`${kind} ${file}: ${specs?.length ? specs.join(', ') : reason}`);
  }
  if (results.some(({ kind }) => kind === 'unjudged')) {
    console.log(`unjudged files: ${JUDGE_HINT}`);
    return 1;
  }
  const factors = results.filter(({ specs, full }) => full || specs?.length);
  if (!factors.length) {
    console.log('no coverage run needed');
    return 0;
  }
  const judgements = declared._judgements ?? {};
  const isJudgeable = ({ kind }) => kind === 'imports' || kind === 'new';
  const everySpecCount = specFiles.length;
  const printedOf = ({ full, specs }) => (full ? everySpecCount : specs.length);
  const printedSet = new Set([...factors.flatMap(({ specs = [] }) => specs), ...extraSpecs]);
  const isLarge =
    factors.some(({ full }) => full) || printedSet.size >= PLANNER_JUDGEMENT_MIN_SPECS;
  const judgementOf = (factor) => {
    const record = judgements[factor.file];
    const sameGained =
      JSON.stringify([...(record?.gained ?? [])].sort()) === JSON.stringify(factor.gained ?? []);
    return record && Array.isArray(record.specs) && sameGained ? record : null;
  };
  let planned = factors;
  if (isLarge) {
    const judgeable = factors.filter(isJudgeable);
    const unjudged = judgeable.filter((factor) => !judgementOf(factor));
    if (unjudged.length) {
      console.log('planner judgement needed (AE-27)');
      for (const factor of unjudged) console.log(`  ${factor.file} (printed ${printedOf(factor)})`);
      return 1;
    }
    planned = factors.map((factor) => {
      if (!judgeable.includes(factor)) return factor;
      const record = judgementOf(factor);
      console.log(`judged: ${factor.file} ${record.specs.length} of ${printedOf(factor)}`);
      return { ...factor, full: false, specs: record.specs };
    });
  }
  if (planned.some(({ full }) => full)) {
    console.log(`coverage run: ${EVERY_SPEC}`);
    return 1;
  }
  const runSet = [
    ...new Set([...planned.flatMap(({ specs = [] }) => specs), ...extraSpecs]),
  ].sort();
  if (isLarge && !runSet.length) {
    console.log('no coverage run needed');
    return 0;
  }
  console.log(`coverage run: ${runSet.join(' ')}`);
  console.log(`  node scripts/e2e-coverage/run-coverage.mjs ${runSet.join(' ')}`);
  console.log('  node scripts/e2e-coverage/spec-source.mjs');
  return 1;
}

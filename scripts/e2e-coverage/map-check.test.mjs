// Tier 1 tests of the AE-27 planner judgement in map-check.mjs (node --test, no git, no stack).
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { checkMap, PLANNER_JUDGEMENT_MIN_SPECS } from './map-check.mjs';

const FACTOR = 'apps/x/a.ts';
const TARGET = 'apps/x/b.ts';
const PATHS = {
  map: 'map.json',
  declared: 'declared.json',
  answers: 'answers.json',
  testsDir: 'tests',
};
const specNames = (count) =>
  Array.from({ length: count }, (_, i) => `S${String(i).padStart(2, '0')}.e2e.spec.ts`);

// The factor file gained an import of TARGET; every spec in `names` runs it but not TARGET.
function runCheck({ names, judgement, extraSpecs = [] }) {
  const root = mkdtempSync(join(tmpdir(), 'map-check-'));
  mkdirSync(join(root, 'tests'));
  mkdirSync(join(root, 'apps/x'), { recursive: true });
  writeFileSync(join(root, FACTOR), "import './b';\n");
  writeFileSync(join(root, TARGET), 'export {};\n');
  const stored = {
    _fileHashes: { [FACTOR]: 'old', [TARGET]: 'same' },
    _fileImports: { [FACTOR]: [] },
    ...Object.fromEntries(names.map((name) => [name, [FACTOR]])),
  };
  writeFileSync(join(root, PATHS.map), JSON.stringify(stored));
  writeFileSync(
    join(root, PATHS.declared),
    JSON.stringify(judgement ? { _judgements: { [FACTOR]: judgement } } : {}),
  );
  const lines = [];
  const original = console.log;
  console.log = (line) => lines.push(line);
  let code;
  try {
    code = checkMap({
      root,
      paths: PATHS,
      sourceFiles: [FACTOR, TARGET],
      hashOf: (file) => (file === TARGET ? 'same' : 'new'),
      extraSpecs,
    });
  } finally {
    console.log = original;
  }
  return { code, out: lines.join('\n') };
}

const record = (specs, gained = [TARGET]) => ({ gained, specs, printed: 40, by: 'planner' });

test('the limit is 35 specs', () => assert.equal(PLANNER_JUDGEMENT_MIN_SPECS, 35));

test('a set under the limit prints its run commands without a judgement', () => {
  const { code, out } = runCheck({ names: specNames(34) });
  assert.equal(code, 1);
  assert.match(out, /coverage run: S00/);
  assert.doesNotMatch(out, /planner judgement needed/);
});

test('an unjudged set of 35 prints the judgement request and no run commands', () => {
  const { code, out } = runCheck({ names: specNames(35) });
  assert.equal(code, 1);
  assert.match(out, /planner judgement needed \(AE-27\)/);
  assert.match(out, new RegExp(`${FACTOR} \\(printed 35\\)`));
  assert.doesNotMatch(out, /coverage run:|run-coverage/);
});

test('a judged factor brings only its kept specs', () => {
  const kept = ['S01.e2e.spec.ts', 'S02.e2e.spec.ts'];
  const { code, out } = runCheck({ names: specNames(40), judgement: record(kept) });
  assert.equal(code, 1);
  assert.match(out, new RegExp(`judged: ${FACTOR} 2 of 40`));
  assert.match(out, /coverage run: S01.e2e.spec.ts S02.e2e.spec.ts$/m);
});

test('a judgement that keeps nothing and no other factor needs no coverage run', () => {
  const { code, out } = runCheck({ names: specNames(40), judgement: record([]) });
  assert.equal(code, 0);
  assert.match(out, new RegExp(`judged: ${FACTOR} 0 of 40`));
  assert.match(out, /no coverage run needed/);
  assert.doesNotMatch(out, /coverage run:/);
});

test('a judgement made for other gained targets is stale and asks again', () => {
  const stale = record(['S01.e2e.spec.ts'], [TARGET, 'apps/x/c.ts']);
  const { code, out } = runCheck({ names: specNames(40), judgement: stale });
  assert.equal(code, 1);
  assert.match(out, /planner judgement needed \(AE-27\)/);
  assert.doesNotMatch(out, /coverage run:/);
});

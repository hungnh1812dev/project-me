import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseArgs, widenToTouchedApps } from './AffectedSpecs.command.ts';
import type { RepoMap, Selection } from './AffectedSpecs.rules.ts';

const repoMap: RepoMap = {
  moduleRoots: [],
  flows: [],
  specs: [
    { path: 'apps/e2e/tests/A.e2e.spec.ts', tags: ['@web'] },
    { path: 'apps/e2e/tests/B.e2e.spec.ts', tags: ['@cms-admin'] },
    { path: 'apps/e2e/tests/C.e2e.spec.ts', tags: ['@cms-api'] },
  ],
};

const scoped: Selection = {
  base: 'abc',
  f0Count: 1,
  rounds: [],
  kind: 'scoped',
  emptyReason: '',
  apps: [],
  flows: [],
  widenings: [],
  reaches: [],
  specs: [],
  totalSpecs: 3,
};

await describe('parseArgs', () => {
  void it('reads --base and --list', () => {
    assert.deepEqual(parseArgs(['--base', 'main', '--list']), { base: 'main', isListOnly: true });
    assert.deepEqual(parseArgs([]), { isListOnly: false });
  });

  void it('rejects an unknown option and a missing base value', () => {
    assert.throws(() => parseArgs(['--nope']), /unknown option/);
    assert.throws(() => parseArgs(['--base']), /needs a ref/);
  });
});

await describe('widenToTouchedApps', () => {
  void it('selects every spec of the app a walk-scope file belongs to', () => {
    const result = widenToTouchedApps(scoped, ['apps/web/src/features/x/Y.ts'], repoMap);
    assert.deepEqual(result.specs, ['apps/e2e/tests/A.e2e.spec.ts']);
    assert.deepEqual(result.apps, ['web']);
  });

  void it('runs the full suite for a file of no app', () => {
    const result = widenToTouchedApps(scoped, ['packages/unknown-pkg/x.ts'], repoMap);
    assert.equal(result.kind, 'full');
    assert.equal(result.specs.length, 3);
  });
});

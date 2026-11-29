import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { walkImporters, type RepoMap } from './AffectedSpecs.rules.ts';
import { formatSummary, selectSpecs } from './AffectedSpecs.selection.ts';

const spec = (name: string, ...tags: string[]) => ({
  path: `apps/e2e/tests/${name}.e2e.spec.ts`,
  tags,
});

const REPO_MAP: RepoMap = {
  specs: [
    spec('Backups', '@cms-admin', '@cms-api', '@backups'),
    spec('Audit', '@cms-api', '@security-audit'),
    spec('MediaAdmin', '@cms-admin', '@cms-api', '@media'),
    spec('Home', '@web'),
    spec('Admin', '@cms-admin'),
    spec('Other', '@cms-api'),
  ],
  moduleRoots: [
    { app: 'cms-api', pattern: 'apps/cms-api/src/modules/*' },
    { app: 'cms-api', pattern: 'apps/cms-api/src/contract' },
    { app: 'cms-admin', pattern: 'apps/cms-admin/src/features/*' },
    { app: 'web', pattern: 'apps/web/src/features/*' },
  ],
  flows: [
    { name: 'backups', modules: ['apps/cms-api/src/modules/backups'] },
    { name: 'security-audit', modules: ['apps/cms-api/src/modules/backups'] },
    {
      name: 'media',
      modules: ['apps/cms-api/src/modules/media', 'apps/cms-admin/src/features/media'],
    },
  ],
};

const names = (paths: string[]) => paths.map((path) => /([A-Za-z]+)\.e2e/.exec(path)?.[1]);

function edgesOf(pairs: Array<[string, string]>) {
  const edges = new Map<string, Set<string>>();
  for (const [imported, importer] of pairs) {
    edges.set(imported, (edges.get(imported) ?? new Set()).add(importer));
  }
  return edges;
}

function select(f0: string[], pairs: Array<[string, string]> = []) {
  const edges = edgesOf(pairs);
  const rounds = walkImporters(f0, edges, () => false);
  return selectSpecs({ base: 'abc', f0, rounds, edges, repoMap: REPO_MAP });
}

await describe('affected specs: selection', () => {
  const backups = 'apps/cms-api/src/modules/backups/Backups.service.ts';

  void it('criterion 1: only none rows give scope empty', () => {
    const selection = select(['docs/x.md', 'README.md']);
    assert.equal(selection.kind, 'empty');
    assert.deepEqual(selection.specs, []);
    assert.match(formatSummary(selection), /scope empty: /);
  });

  void it('criterion 2: a module takes its flows and the flows of its importers', () => {
    const importer = 'apps/cms-api/src/modules/media/Media.service.ts';
    const selection = select([backups], [[backups, importer]]);
    assert.deepEqual(names(selection.specs), ['Backups', 'Audit', 'MediaAdmin']);
    assert.equal(selection.rounds[0]?.newSpecs, 1);
  });

  void it('criterion 3: a shared e2e file takes the specs that import it', () => {
    const shared = 'apps/e2e/src/Mailpit.client.ts';
    const helper = 'apps/e2e/src/Other.fixture.ts';
    const selection = select(
      [shared],
      [
        [shared, helper],
        [helper, 'apps/e2e/tests/Home.e2e.spec.ts'],
      ],
    );
    assert.deepEqual(names(selection.specs), ['Home']);
    assert.equal(selection.widenings.length, 0);
  });

  void it('criterion 3: an unimported shared e2e file runs the whole suite', () => {
    assert.equal(select(['apps/e2e/src/Unused.client.ts']).kind, 'full');
  });

  void it('criterion 5: an app Dockerfile takes that app', () => {
    const selection = select(['apps/web/Dockerfile']);
    assert.deepEqual(names(selection.specs), ['Home']);
    assert.deepEqual(selection.widenings, [{ file: 'apps/web/Dockerfile', app: 'web', row: 9 }]);
  });

  void it('criterion 7: counts add up on a diamond', () => {
    const f0 = ['apps/web/src/features/x/A.ts'];
    const edges = edgesOf([
      [f0[0] ?? '', 'b'],
      [f0[0] ?? '', 'c'],
      ['b', 'd'],
      ['c', 'd'],
    ]);
    const rounds = walkImporters(f0, edges, () => false);
    const selection = selectSpecs({ f0, rounds, edges, repoMap: REPO_MAP });
    assert.equal(
      selection.rounds.reduce((sum, round) => sum + round.newFiles, 0),
      3,
    );
  });

  void it('criterion 10, 4: selector files, lock and compose run the full suite', () => {
    for (const file of ['apps/e2e/src/AffectedSpecs.rules.ts', 'pnpm-lock.yaml']) {
      const selection = select([file]);
      assert.equal(selection.kind, 'full');
      assert.equal(selection.specs.length, REPO_MAP.specs.length);
    }
  });

  void it('criterion 12: media adds its cms-admin specs and the reach line', () => {
    const selection = select(['apps/cms-api/src/modules/media/Media.service.ts']);
    assert.deepEqual(names(selection.specs), ['MediaAdmin']);
    assert.deepEqual(selection.reaches, [
      {
        file: 'apps/cms-api/src/modules/media/Media.service.ts',
        target: 'cms-admin',
        reason: 'flow media',
      },
    ]);
    assert.match(formatSummary(selection), /-> cms-admin \(flow media\)/);
  });

  void it('criterion 13: public-constants.json takes all three apps', () => {
    const selection = select(['apps/cms-api/content/public-constants.json']);
    assert.deepEqual(names(selection.specs), [
      'Backups',
      'Audit',
      'MediaAdmin',
      'Home',
      'Admin',
      'Other',
    ]);
  });

  void it('criterion 13: a constants file the contract module imports reaches both frontends', () => {
    const file = 'apps/cms-api/src/common/Limits.constants.ts';
    const contract = 'apps/cms-api/src/contract/Public.ts';
    const selection = select([file], [[file, contract]]);
    assert.ok(['Home', 'Admin'].every((name) => names(selection.specs).includes(name)));
    assert.equal(selection.reaches.length, 2);
  });

  void it('a constants file the contract does not import adds no frontend spec', () => {
    const file = 'apps/cms-api/src/common/Limits.constants.ts';
    const selection = select([file]);
    assert.deepEqual(selection.reaches, []);
    assert.deepEqual(names(selection.specs), ['Backups', 'Audit', 'MediaAdmin', 'Other']);
  });

  void it('criterion 14: schema.graphql takes @web and @cms-api', () => {
    const selection = select(['apps/cms-api/content/schema.graphql']);
    assert.deepEqual(names(selection.specs), ['Backups', 'Audit', 'MediaAdmin', 'Home', 'Other']);
  });

  void it('a walked route file adds nothing; an unplaced changed file takes its app', () => {
    const route = 'apps/web/src/app/page.tsx';
    const unplaced = 'apps/web/src/utils/Format.ts';
    const selection = select([unplaced], [[unplaced, route]]);
    assert.deepEqual(names(selection.specs), ['Home']);
    assert.equal(selection.widenings[0]?.row, 13);
  });

  void it('an unplaced changed file whose walk reached a placed file adds nothing itself', () => {
    const unplaced = 'apps/web/src/utils/Format.ts';
    const placed = 'apps/cms-admin/src/features/media/Card.tsx';
    const selection = select([unplaced], [[unplaced, placed]]);
    assert.deepEqual(selection.widenings, []);
  });

  void it('a form-commons file takes cms-admin and web', () => {
    const selection = select(['packages/form-commons/src/utils/Cn.ts']);
    assert.deepEqual(selection.apps, ['cms-admin', 'web']);
  });

  void it('a cms-api flow naming a cms-admin module is not narrowed to @cms-api', () => {
    const selection = select(['apps/cms-api/src/modules/media/Media.service.ts']);
    assert.ok(selection.specs.some((path) => path.includes('MediaAdmin')));
  });

  void it('folds widenings past the line limit', () => {
    const files = Array.from({ length: 30 }, (_, i) => `apps/web/Dockerfile${i}`);
    const selection = selectSpecs({
      f0: files.map(() => 'apps/web/package.json'),
      rounds: [],
      edges: new Map(),
      repoMap: REPO_MAP,
    });
    const lines = formatSummary(selection).split('\n');
    assert.ok(lines.length <= 20);
    assert.match(lines.at(-2) ?? '', /^\+\d+ more$/);
    assert.equal(files.length, 30);
  });

  void it('criterion 9: the summary names base, F0, one line per round, scope and spec count', () => {
    const file = 'apps/cms-api/src/modules/backups/Backups.service.ts';
    const selection = select([file], [[file, 'apps/cms-api/src/modules/backups/Other.ts']]);
    const lines = formatSummary(selection).split('\n');
    assert.equal(lines[0], 'base abc');
    assert.equal(lines[1], 'F0: 1 files');
    assert.match(lines[2] ?? '', /^F1: \d+ files, \d+ specs$/);
    assert.ok(lines.some((line) => line.startsWith('scope: ')));
    assert.match(lines.at(-1) ?? '', /^specs \d+ of 6$/);
  });
});

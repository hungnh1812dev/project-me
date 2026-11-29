import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { CONFIG_RULES } from './AffectedSpecs.constants.ts';
import {
  fileEdgesOf,
  matchConfigRule,
  parseFlowModules,
  parseModuleRoots,
  parseSpecTags,
  walkImporters,
} from './AffectedSpecs.rules.ts';

const ROW_SAMPLES: ReadonlyArray<[number, string, unknown]> = [
  [1, 'apps/e2e/src/AffectedSpecs.rules.ts', 'full'],
  [2, 'docs/x.md', 'none'],
  [3, 'apps/web/eslint.config.mjs', 'none'],
  [4, 'apps/web/src/Foo.test.tsx', 'none'],
  [5, 'scripts/release-notes.sh', 'none'],
  [6, 'pnpm-lock.yaml', 'full'],
  [7, 'docker-compose.smoke.yml', 'full'],
  [8, 'apps/e2e/playwright.config.ts', 'full'],
  [9, 'apps/web/Dockerfile', ['web']],
  [10, 'apps/cms-api/content/public-constants.json', ['cms-api', 'cms-admin', 'web']],
  [10, 'apps/cms-api/content/schema.graphql', ['cms-api', 'web']],
  [11, 'apps/cms-api/prisma/schema.prisma', ['cms-api']],
  [12, 'packages/form-commons/package.json', ['cms-admin', 'web']],
  [13, 'apps/cms-api/src/modules/backups/x.ts', 'walk'],
  [14, 'Makefile', 'full'],
];

await describe('affected specs: config rule table', () => {
  void it('has the 14 rows in order', () => {
    assert.deepEqual(
      CONFIG_RULES.map((rule) => rule.row),
      Array.from({ length: 14 }, (_, index) => index + 1),
    );
  });

  for (const [row, path, scope] of ROW_SAMPLES) {
    void it(`row ${row} matches ${path}`, () => {
      assert.deepEqual(matchConfigRule(path), { row, scope });
    });
  }

  void it('lets the first match win', () => {
    assert.equal(matchConfigRule('apps/cms-api/content/public-constants.json').row, 10);
  });
});

await describe('affected specs: parsers', () => {
  void it('parses tag options', () => {
    const source = `test('a', { tag: ['@web', '@sign-in'] }, () => {});\ntest('b', { tag: ['@cms-api'] }, () => {});`;
    assert.deepEqual(parseSpecTags(source), [['@web', '@sign-in'], ['@cms-api']]);
  });

  void it('parses module roots and skips comments', () => {
    const text = '# c\n\ncms-api apps/cms-api/src/modules/*\nweb apps/web/src/components\n';
    assert.deepEqual(parseModuleRoots(text), [
      { app: 'cms-api', pattern: 'apps/cms-api/src/modules/*' },
      { app: 'web', pattern: 'apps/web/src/components' },
    ]);
  });

  void it('parses the flow front matter modules', () => {
    const md = '---\nflow: x\nmodules: apps/a/b, apps/c/d\n---\n\n# X\nmodules: no\n';
    assert.deepEqual(parseFlowModules(md), ['apps/a/b', 'apps/c/d']);
    assert.deepEqual(parseFlowModules('# no front matter'), []);
  });
});

await describe('affected specs: file edges', () => {
  void it('keeps import edges between files and drops the rest', () => {
    const graph = {
      nodes: [
        { id: 'a', source_file: 'x/A.ts' },
        { id: 'a2', source_file: 'x/A.ts' },
        { id: 'b', source_file: 'x/B.ts' },
        { id: 'c', source_file: 'x/C.ts' },
        { id: 'outside' },
      ],
      links: [
        { source: 'a', target: 'b', relation: 'imports' },
        { source: 'c', target: 'b', relation: 're_exports' },
        { source: 'c', target: 'outside', relation: 'imports' },
        { source: 'a', target: 'c', relation: 'calls' },
        { source: 'a', target: 'a2', relation: 'imports' },
      ],
    };
    const edges = fileEdgesOf(graph);
    assert.deepEqual([...(edges.get('x/B.ts') ?? [])].sort(), ['x/A.ts', 'x/C.ts']);
    assert.equal(edges.size, 1);
  });
});

function edgesOf(pairs: Array<[string, string]>) {
  const edges = new Map<string, Set<string>>();
  for (const [imported, importer] of pairs) {
    edges.set(imported, (edges.get(imported) ?? new Set()).add(importer));
  }
  return edges;
}

await describe('affected specs: walk', () => {
  void it('counts a file reached by two paths once and sums to seen minus F0', () => {
    const edges = edgesOf([
      ['a', 'b'],
      ['a', 'c'],
      ['b', 'd'],
      ['c', 'd'],
      ['d', 'e'],
    ]);
    const rounds = walkImporters(['a'], edges, () => false);
    assert.deepEqual(rounds, [['b', 'c'], ['d'], ['e']]);
    assert.equal(rounds.flat().length, 5 - 1);
  });

  void it('ends on a cycle', () => {
    const edges = edgesOf([
      ['a', 'b'],
      ['b', 'a'],
      ['b', 'c'],
      ['c', 'b'],
    ]);
    assert.deepEqual(
      walkImporters(['a'], edges, () => false),
      [['b'], ['c']],
    );
  });

  void it('stops when every spec is selected', () => {
    const edges = edgesOf([
      ['a', 'b'],
      ['b', 'c'],
    ]);
    const rounds = walkImporters(['a'], edges, (found) => found.length >= 1);
    assert.deepEqual(rounds, [['b']]);
    assert.deepEqual(
      walkImporters(['a'], edges, () => true),
      [],
    );
  });

  void it('has no depth cap: a chain of 12 files is walked to its end', () => {
    const chain = Array.from({ length: 13 }, (_, index) => `f${index}`);
    const pairs = chain.slice(1).map((file, index): [string, string] => [chain[index] ?? '', file]);
    const rounds = walkImporters(['f0'], edgesOf(pairs), () => false);
    assert.equal(rounds.length, 12);
    assert.deepEqual(rounds.at(-1), ['f12']);
  });
});

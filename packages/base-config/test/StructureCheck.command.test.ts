import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { runStructureCheck } from '../src/StructureCheck.command.ts';

const roots: string[] = [];
const lines = (count: number, prefix = 'const a'): string =>
  Array.from({ length: count }, (_, i) => `${prefix}${i} = ${i};`).join('\n') + '\n';

function makePackage(
  files: Record<string, string>,
  config: object | null = {},
  tsconfig?: object,
): string {
  const root = mkdtempSync(join(tmpdir(), 'structure-check-'));
  roots.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  if (config) writeFileSync(join(root, 'structure-check.json'), JSON.stringify(config));
  if (tsconfig) writeFileSync(join(root, 'tsconfig.json'), JSON.stringify(tsconfig));
  return root;
}

function run(...args: string[]): { code: number; out: string[] } {
  const out: string[] = [];
  return { code: runStructureCheck(args, (line) => out.push(line)), out };
}

process.once('exit', () => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

await test('reports a relative cycle with its files in order and skips type-only imports', () => {
  const root = makePackage({
    'src/a.ts': `import { b } from './b';\nexport const a = b;\n${lines(30)}`,
    'src/b.ts': `import { a } from './c.ts';\nexport const b = a;\n${lines(30, 'const b')}`,
    'src/c.ts': `import { b } from './b.js';\nexport const c = b;\nexport type { T } from './a';\nimport type { U } from './a';\n${lines(30, 'const c')}`,
  });
  const { code, out } = run(root);
  assert.equal(code, 1);
  assert.match(
    out[0] as string,
    /^import-cycle src\/b\.ts: src\/b\.ts -> src\/c\.ts -> src\/b\.ts - /,
  );
  assert.equal(out.filter((line) => line.startsWith('import-cycle')).length, 1);
});

await test('follows tsconfig paths aliases through extends and ignores bare packages', () => {
  const root = makePackage(
    {
      'src/a.ts': `import { b } from '@/b';\nimport x from 'react';\nexport const a = b;\n${lines(30)}`,
      'src/b.ts': `import { a } from '@/a';\nexport const b = a;\n${lines(30, 'const b')}`,
      'base.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
    },
    {},
    { extends: './base.json' },
  );
  const { code, out } = run(root);
  assert.equal(code, 1);
  assert.match(
    out[0] as string,
    /^import-cycle src\/a\.ts: src\/a\.ts -> src\/b\.ts -> src\/a\.ts/,
  );
});

await test('passes when imports run one way', () => {
  const root = makePackage({
    'src/a.ts': `import { b } from './b';\nexport const a = b;\n${lines(30)}`,
    'src/b.ts': `export const b = 1;\n${lines(30, 'const b')}`,
  });
  assert.deepEqual(run(root), { code: 0, out: [`${root}: new 0, stale 0, debt 0, accepted 0`] });
});

const duplicateFiles = {
  'src/a.ts': `export function twin() {}\nexport { inner as renamed };\nexport const GET = 1;\n${lines(30)}`,
  'src/b.ts': `export const twin = 1;\nexport const GET = 2;\nexport { other as renamed };\n${lines(30, 'const b')}`,
  'src/a.test.ts': `export const twin = 3;\n${lines(30, 'const t')}`,
};

await test('reports one line per copy of a duplicated name, skipping tests', () => {
  const { out } = run(makePackage(duplicateFiles, { frameworkNames: ['GET'] }));
  const found = out.filter((line) => line.startsWith('duplicate-export'));
  assert.equal(found.length, 4);
  assert.match(
    found[0] as string,
    /^duplicate-export src\/a\.ts renamed: exported from src\/a\.ts, src\/b\.ts - /,
  );
  assert.match(found[1] as string, /^duplicate-export src\/b\.ts renamed: /);
  assert.match(found[2] as string, /^duplicate-export src\/a\.ts twin: /);
  assert.match(found[3] as string, /^duplicate-export src\/b\.ts twin: /);
});

await test('a third copy of a baselined duplicate name is a new violation', () => {
  const files = {
    'src/a.ts': `export const dup = 1;\n${lines(30)}`,
    'src/b.ts': `export const dup = 2;\n${lines(30, 'const b')}`,
    'src/c.ts': `export const dup = 3;\n${lines(30, 'const c')}`,
  };
  const debt = ['src/a.ts', 'src/b.ts'].map((path) => ({
    rule: 'duplicate-export',
    path,
    symbol: 'dup',
  }));
  const { code, out } = run(makePackage(files, { debt }));
  assert.equal(code, 1);
  assert.match(out[0] as string, /^duplicate-export src\/c\.ts dup: /);
});

await test('flags oversized, tiny and crowded, and honours each exemption', () => {
  const crowded = Object.fromEntries(
    Array.from({ length: 13 }, (_, i) => [`src/crowd/File${i}.ts`, lines(30, `const f${i}_`)]),
  );
  const root = makePackage(
    {
      'src/Big.ts': lines(301),
      'src/Small.ts': 'export const small = 1;\n',
      'src/index.ts': 'export {};\n',
      'src/Wiring.module.ts': 'export const m = 1;\n',
      'src/Boot.setup.tsx': 'export const s = 1;\n',
      'src/Widget.tsx': 'export const Widget = 1;\n',
      'src/types.d.ts': 'declare const x: number;\n',
      'src/page.tsx': 'export const p = 1;\n',
      'src/Fixture.test.ts': 'x\n',
      'src/Some.mock.ts': 'x\n',
      'src/Some.fixture.ts': 'x\n',
      'src/generated/Out.ts': 'export const o = 1;\n',
      ...crowded,
    },
    { frameworkNames: ['page'], ignore: ['src/generated'] },
  );
  const { out } = run(root);
  assert.deepEqual(
    out.filter((line) => !line.includes(': new')).map((line) => line.split(':')[0]),
    ['oversized-file src/Big.ts', 'tiny-file src/Small.ts', 'crowded-folder src/crowd'],
  );
});

await test('counts fixture files in a test folder', () => {
  const root = makePackage(
    { 'test/One.fixture.ts': 'export const one = 1;\n' },
    { sourceRoots: ['test'] },
  );
  assert.match(run(root).out[0] as string, /^tiny-file test\/One\.fixture\.ts: 1 lines/);
});

await test('counts fixtures only under the folders countedFixtureFolders lists', () => {
  const files = {
    'src/One.fixture.ts': 'export const one = 1;\n',
    'src/deep/Two.fixture.ts': 'export const two = 1;\n',
    'lib/Three.fixture.ts': 'export const three = 1;\n',
  };
  const tinyPaths = (config: object) =>
    run(makePackage(files, { sourceRoots: ['src', 'lib'], ...config })).out.filter((line) =>
      line.startsWith('tiny-file'),
    );
  assert.equal(tinyPaths({}).length, 0);
  assert.equal(tinyPaths({ countedFixtureFolders: ['src'] }).length, 2);
  assert.equal(tinyPaths({ countedFixtureFolders: ['src/deep'] }).length, 1);
  assert.equal(tinyPaths({ countedFixtureFolders: ['lib', 'src'] }).length, 3);
});

const smallFile = { 'src/Small.ts': 'export const small = 1;\n' };

await test('accepts a violation in debt or accepted and counts them', () => {
  const debt = makePackage(smallFile, { debt: [{ rule: 'tiny-file', path: 'src/Small.ts' }] });
  assert.deepEqual(run(debt), { code: 0, out: [`${debt}: new 0, stale 0, debt 1, accepted 0`] });
  const accepted = makePackage(smallFile, {
    accepted: [{ rule: 'tiny-file', path: 'src/Small.ts', why: 'by design' }],
  });
  assert.equal(run(accepted).out[0], `${accepted}: new 0, stale 0, debt 0, accepted 1`);
});

await test('fails on a stale debt entry', () => {
  const root = makePackage(
    { 'src/Fine.ts': lines(30) },
    { debt: [{ rule: 'tiny-file', path: 'src/Gone.ts' }] },
  );
  const { code, out } = run(root);
  assert.equal(code, 1);
  assert.equal(out[0], 'tiny-file src/Gone.ts: stale debt: delete the entry');
});

await test('fails on an accepted entry without why', () => {
  const root = makePackage(smallFile, { accepted: [{ rule: 'tiny-file', path: 'src/Small.ts' }] });
  assert.match(run(root).out[0] as string, /accepted entry without why/);
});

await test("writes today's violations as debt, then refuses to overwrite", () => {
  const root = makePackage({ 'src/Small.ts': 'export const small = 1;\n' }, null);
  assert.equal(run('--init', root).code, 0);
  const written = JSON.parse(readFileSync(join(root, 'structure-check.json'), 'utf8')) as {
    debt: unknown;
  };
  assert.deepEqual(written.debt, [{ rule: 'tiny-file', path: 'src/Small.ts' }]);
  writeFileSync(join(root, 'src/Big.ts'), lines(301));
  const second = run('--init', root);
  assert.equal(second.code, 1);
  assert.match(second.out[0] as string, /refusing to overwrite/);
  assert.equal(run(root).code, 1);
});

await test('checks every workspace package and fails one with source and no structure-check.json', () => {
  const repo = makePackage(
    {
      'pnpm-workspace.yaml': "packages:\n  - 'apps/*'\n  - 'packages/*'\n",
      'apps/a/package.json': '{}',
      'apps/a/src/Fine.ts': lines(30),
      'packages/b/package.json': '{}',
      'packages/b/src/Fine.ts': lines(30),
      'packages/docs/package.json': '{}',
    },
    null,
  );
  writeFileSync(join(repo, 'apps/a/structure-check.json'), '{}');
  const { code, out } = run('--all', repo);
  assert.equal(code, 1);
  assert.deepEqual(out, [
    'apps/a: new 0, stale 0, debt 0, accepted 0',
    'packages/b: missing structure-check.json',
  ]);
  assert.ok(existsSync(join(repo, 'apps/a/structure-check.json')));
});

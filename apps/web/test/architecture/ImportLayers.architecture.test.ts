import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Lower layers never import upper ones (docs/apps/web/RULES.md "web layers"):
 * app > views > components > features > apis > lib > config.
 */
const SRC_DIR = resolve(import.meta.dirname, '../../src');
const RELATIVE_OR_ALIAS_IMPORT = /from\s+'([^']+)'/g;

const FORBIDDEN_IMPORTS: Record<string, readonly string[]> = {
  config: ['app', 'views', 'components', 'features', 'apis', 'lib'],
  lib: ['app', 'views', 'components', 'features', 'apis'],
  apis: ['app', 'views', 'components', 'features'],
  features: ['app', 'views', 'components'],
  components: ['app', 'views'],
  views: ['app'],
};

function sourceFilesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFilesIn(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

/** The layer of a file under src/: its first folder, `features` for `features/<name>`. */
function layerOf(file: string): string | null {
  const first = relative(SRC_DIR, file).split('/')[0] ?? '';
  return Object.keys(FORBIDDEN_IMPORTS).includes(first) || first === 'app' ? first : null;
}

function layerImports(): { file: string; spec: string; layer: string; target: string }[] {
  return sourceFilesIn(SRC_DIR).flatMap((file) => {
    const layer = layerOf(file);
    if (!layer) return [];
    const source = readFileSync(file, 'utf8');
    return [...source.matchAll(RELATIVE_OR_ALIAS_IMPORT)].flatMap(([, spec = '']) => {
      const target = spec.startsWith('@/')
        ? spec.slice(2)
        : spec.startsWith('.')
          ? relative(SRC_DIR, resolve(file, '..', spec))
          : null;
      if (target === null) return [];
      const first = target.split('/')[0] ?? '';
      return [{ file: relative(SRC_DIR, file), spec, layer, target: first }];
    });
  });
}

describe('import layers', () => {
  it('keeps lower layers from importing the layers above them', () => {
    const violations = layerImports().filter(({ layer, target }) =>
      (FORBIDDEN_IMPORTS[layer] ?? []).includes(target),
    );
    expect(violations.map(({ file, spec }) => `${file} imports ${spec}`)).toEqual([]);
  });

  it('sees the real imports, so an empty result above means no violations', () => {
    expect(layerImports().length).toBeGreaterThan(50);
  });
});

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

import { listSourceFiles } from './ImportGraph.analyzer';
import { MODULES_PREFIX, SRC_ROOT } from './SourcePaths.constants';

/**
 * A module facade exports no adapter. The names below are the exceptions: the
 * CLIs run without Nest, so they build these by hand.
 */
const CLI_ADAPTER_EXPORTS: readonly string[] = [
  'DEFAULT_CONTENT_PATHS',
  'PrismaAuditLogRepository',
  'loadDefinitions',
  'roleSeedServiceOf',
];

const FACADE_FILE = 'index.ts';
const ADAPTER_EXPORT = /export\s+(?:type\s+)?(\*|\{[^}]*\})\s*from\s*'\.\/adapters\/[^']+'/g;

function adapterNamesExportedBy(source: string): string[] {
  return [...source.matchAll(ADAPTER_EXPORT)].flatMap(([, names = '']) =>
    names
      .replace(/[{}]/g, '')
      .split(',')
      .map((name) => name.trim())
      .filter((name) => name !== ''),
  );
}

describe('module facades export no adapter', () => {
  it('reads named, multi-line and star exports', () => {
    const source =
      "export { a } from './adapters/A';\nexport {\n  b,\n  c,\n} from './adapters/B';\nexport * from './adapters/C';\nexport { d } from './domain/D';";
    expect(adapterNamesExportedBy(source)).toEqual(['a', 'b', 'c', '*']);
  });

  it('only the names the CLIs build by hand leave adapters/', () => {
    const names = listSourceFiles(SRC_ROOT)
      .filter(({ file }) => file.startsWith(MODULES_PREFIX) && basename(file) === FACADE_FILE)
      .flatMap(({ absolutePath }) => adapterNamesExportedBy(readFileSync(absolutePath, 'utf8')));
    expect(names.sort()).toEqual(CLI_ADAPTER_EXPORTS);
  });
});

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';

import * as authFacade from '@/features/auth';
import * as appWiring from '@/features/auth/AuthWiring.setup';

const SRC_DIR = resolve(import.meta.dirname, '../../src');
const FEATURES_DIR = resolve(SRC_DIR, 'features');
const EXPORT_LIST = /export\s+(?:type\s+)?\{([^}]+)\}/g;
const PARENT_IMPORT = /from\s+'(\.\.\/[^']+)'/g;
const TEST_FILE = /\.test\.tsx?$/;
const SOURCE_FILE = /\.tsx?$/;

function indexFileOf(feature: string): string {
  return join(FEATURES_DIR, feature, 'index.ts');
}

function namesExportedBy(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(EXPORT_LIST)]
    .flatMap(([, names = '']) => names.split(','))
    .map((name) => name.trim())
    .filter(Boolean)
    .sort();
}

function sourceFilesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFilesIn(path);
    return SOURCE_FILE.test(entry) && !TEST_FILE.test(entry) ? [path] : [];
  });
}

function featureFolders(): string[] {
  return readdirSync(FEATURES_DIR)
    .map((entry) => join(FEATURES_DIR, entry))
    .filter((path) => statSync(path).isDirectory());
}

// A deep import (`../x/sub`) that leaves the importer's feature folder for another
// feature. Sub-folders of one feature (`../login/Auth.api` inside auth/session) are fine.
function deepCrossFeatureImports(): string[] {
  return featureFolders()
    .flatMap(sourceFilesIn)
    .flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(PARENT_IMPORT)]
        .filter(([, spec = '']) => {
          const target = relative(FEATURES_DIR, resolve(dirname(file), spec));
          const ownFeature = relative(FEATURES_DIR, file).split('/')[0];
          return (
            !target.startsWith('..') && target.includes('/') && target.split('/')[0] !== ownFeature
          );
        })
        .map(([statement]) => `${file.replace(FEATURES_DIR, '')}: ${statement}`),
    );
}

const FACADE_EXPORTS: Record<string, string[]> = {
  access: [
    'CONTENT_WILDCARD_SUBJECT',
    'PermissionAction',
    'isForbidden',
    'toAccessError',
    'useCallerAccess',
  ],
  auth: [
    'PASSWORDS_MATCH_ISSUE',
    'Session',
    'newPasswordShape',
    'passwordsMatch',
    'useCurrentUser',
    'useEmailCode',
    'useReviewerSession',
    'useSession',
  ],
  media: [
    'ImageInsertDialog',
    'MEDIA_KINDS',
    'MEDIA_SUBJECT',
    'MediaField',
    'MediaKind',
    'MediaPickerDialog',
    'mediaToApi',
    'mediaToForm',
    'UploadDialog',
  ],
  security: ['ConfirmWithCodeForm', 'useSecurityApi'],
};

describe('feature facades', () => {
  it.each(Object.entries(FACADE_EXPORTS))(
    '%s exposes exactly its listed names',
    (feature, names) => {
      expect(namesExportedBy(indexFileOf(feature))).toEqual([...names].sort());
    },
  );

  it.each(Object.keys(FACADE_EXPORTS))('%s keeps no wildcard export in its facade', (feature) => {
    expect(readFileSync(indexFileOf(feature), 'utf8')).not.toMatch(/export\s+\*/);
  });

  it('has every cross-feature import target an index.ts', () => {
    expect(deepCrossFeatureImports()).toEqual([]);
  });
});

describe('auth feature boundary', () => {
  it('exposes only the narrow hooks and form helpers at runtime', () => {
    expect(Object.keys(authFacade).sort()).toEqual([
      'PASSWORDS_MATCH_ISSUE',
      'newPasswordShape',
      'passwordsMatch',
      'useCurrentUser',
      'useEmailCode',
      'useReviewerSession',
      'useSession',
    ]);
  });

  it('gives the app only what wiring needs', () => {
    expect(Object.keys(appWiring).sort()).toEqual([
      'accessTokenOf',
      'authReducer',
      'browserCrossTabOptions',
      'createAuthApi',
      'createSession',
      'followReviewerReadCache',
      'installAuthInterceptor',
      'sessionKindOf',
    ]);
  });
});

describe('list tables', () => {
  const MATRIX_FILES = ['PermissionMatrix.tsx', 'TokenScopeEditor.tsx'];

  it('keeps hand-written tables to the two matrices; lists use SortableSheet', () => {
    const withTable = sourceFilesIn(SRC_DIR)
      .filter((file) => readFileSync(file, 'utf8').includes('<table'))
      .map((file) => basename(file))
      .sort();
    expect(withTable).toEqual(MATRIX_FILES);
  });
});

// Comments describe the code, not the backlog: task and question IDs rot once
// the backlog is archived. SPEC IDs (`D9`, `§9`) stay and are not matched.
const BACKLOG_ID = /\b(T\d{1,3}[a-z]?|OS\d+|Q-?[A-Z]*\d+)\b/;
const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g;
const LINE_COMMENT = /(?:^|\s)\/\/.*$/gm;

function backlogIdsInComments(text: string): string[] {
  const comments = [...(text.match(BLOCK_COMMENT) ?? []), ...(text.match(LINE_COMMENT) ?? [])];
  return comments.flatMap((comment) =>
    comment
      .split('\n')
      .map((line) => BACKLOG_ID.exec(line)?.[1])
      .filter((id): id is string => id !== undefined),
  );
}

describe('comments carry no backlog IDs', () => {
  it('no non-test source comment names a task, question or OS ID', () => {
    const offenders = sourceFilesIn(SRC_DIR)
      .map((file) => ({
        file: file.replace(SRC_DIR, ''),
        ids: backlogIdsInComments(readFileSync(file, 'utf8')),
      }))
      .filter(({ ids }) => ids.length > 0);
    expect(offenders).toEqual([]);
  });

  describe('the guard itself', () => {
    it('flags task, question and OS IDs in block, doc and line comments', () => {
      expect(backlogIdsInComments('/** Throttle (T10a). */')).toEqual(['T10a']);
      expect(backlogIdsInComments('const a = 1; // see Q-G4')).toEqual(['Q-G4']);
      expect(backlogIdsInComments('/*\n * OS4 walk\n * and Q5\n */')).toEqual(['OS4', 'Q5']);
    });

    it('ignores SPEC IDs, section marks, 2fa and code outside comments', () => {
      expect(backlogIdsInComments('/** SPEC D9, D14 and §9 for 2fa. */')).toEqual([]);
      expect(backlogIdsInComments('Date.parse(`${raw}T00:00:00Z`);')).toEqual([]);
      expect(backlogIdsInComments("const kind = 'T10';")).toEqual([]);
      expect(backlogIdsInComments("fetch('https://x.test/T10')")).toEqual([]);
    });
  });
});

// Which top-level folder under src/ each layer may not import from. Lint enforces the
// same rules per folder; this test reads the import statements directly, so a lint
// config change cannot silently drop one.
const LAYER_FORBIDS: Record<string, string[]> = {
  lib: ['app', 'components', 'features', 'views'],
  config: ['app', 'components', 'features', 'views'],
  components: ['app', 'views'],
  features: ['app', 'views'],
  views: ['app'],
};
const ALIAS_FOLDERS: Record<string, string> = {
  '@/': '',
  '@config/': 'config',
  '@components/': 'components',
  '@features/': 'features',
  '@lib/': 'lib',
  '@styles/': 'styles',
  '@views/': 'views',
};
const MODULE_SPECIFIER = /(?:from\s+|import\(\s*|vi\.mock\(\s*)'([^']+)'/g;

function folderImported(file: string, spec: string): string | undefined {
  if (spec.startsWith('.')) {
    const target = relative(SRC_DIR, resolve(dirname(file), spec));
    return target.startsWith('..') ? undefined : target.split('/')[0];
  }
  const alias = Object.keys(ALIAS_FOLDERS).find((prefix) => spec.startsWith(prefix));
  if (alias === undefined) return undefined;
  const rest = spec.slice(alias.length);
  return ALIAS_FOLDERS[alias] || rest.split('/')[0];
}

function layerImports() {
  return Object.entries(LAYER_FORBIDS).flatMap(([layer, forbidden]) =>
    sourceFilesIn(join(SRC_DIR, layer)).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(MODULE_SPECIFIER)].map(([, spec = '']) => ({
        file: relative(SRC_DIR, file),
        spec,
        folder: folderImported(file, spec),
        forbidden: forbidden.includes(folderImported(file, spec) ?? ''),
      })),
    ),
  );
}

// Known imports the table forbids, each to be removed. config/locales/en/Reviewer.ts reads
// the note length limit from features/reviewer; moving that number into config/ clears it.
const KNOWN_LAYER_IMPORTS = ['config/locales/en/Reviewer.ts'];

describe('import layers', () => {
  it('keeps lower layers from importing the layers above them', () => {
    const violations = layerImports()
      .filter(({ forbidden, file }) => forbidden && !KNOWN_LAYER_IMPORTS.includes(file))
      .map(({ file, spec }) => `${file} imports '${spec}'`);
    expect(violations).toEqual([]);
  });

  it('sees the real imports, so an empty result above means no violations', () => {
    expect(layerImports().filter(({ folder }) => folder !== undefined).length).toBeGreaterThan(50);
  });
});

export type ConfigScope = 'none' | 'full' | 'walk' | 'own-app' | readonly string[];

export interface ConfigRule {
  row: number;
  globs: readonly string[];
  /** A record gives each glob its own scope; `own-app` is the `apps/<app>` folder of the path. */
  scope: ConfigScope | Readonly<Record<string, ConfigScope>>;
}

export const CMS_API = 'cms-api';
export const CMS_ADMIN = 'cms-admin';
export const WEB = 'web';
export const E2E_APP = 'e2e';
export const FORM_COMMONS = 'form-commons';
export const FULL_SCOPE = 'full';
const APPS_GLOB = `{${CMS_API},${CMS_ADMIN},${WEB}}`;

/** The AE-7 table of docs/flows/affected-e2e/SPEC.md; first match, top to bottom, decides. */
export const CONFIG_RULES: readonly ConfigRule[] = [
  { row: 1, globs: ['apps/e2e/src/AffectedSpecs.*'], scope: 'full' },
  {
    row: 2,
    globs: [
      '**/*.md',
      'docs/**',
      '.claude/**',
      '.agent-state/**',
      'tasks/**',
      'graphify-out/**',
      'demo/**',
      '.github/**',
      '.husky/**',
      'LICENSE',
      'NOTICE',
      'abyssdev.code-workspace',
      '**/.env.example',
    ],
    scope: 'none',
  },
  {
    row: 3,
    globs: [
      '**/eslint.config.*',
      '**/oxlint.config.*',
      '**/.prettierrc*',
      '.prettierignore',
      'packages/base-config/**',
    ],
    scope: 'none',
  },
  {
    row: 4,
    globs: [
      `apps/${APPS_GLOB}/test/**`,
      'packages/*/test/**',
      '**/*.test.ts',
      '**/*.test.tsx',
      'apps/cms-api/**/*.spec.ts',
      '**/vitest.config.*',
      'apps/cms-api/jest.config.*',
    ],
    scope: 'none',
  },
  {
    row: 5,
    globs: ['scripts/release*', 'scripts/local-registry-push*', 'scripts/lib/demo-seed.sh'],
    scope: 'none',
  },
  {
    row: 6,
    globs: [
      'package.json',
      'pnpm-lock.yaml',
      'pnpm-workspace.yaml',
      'turbo.json',
      'tsconfig.base.json',
      '.nvmrc',
      '.dockerignore',
    ],
    scope: 'full',
  },
  {
    row: 7,
    globs: [
      'docker-compose.*.yml',
      'scripts/smoke*',
      'scripts/smoke/**',
      'scripts/stack/**',
      'scripts/db/**',
      'scripts/lib/stack-seed.sh',
      'scripts/lib/expected-output.sh',
      'scripts/dev-stack.sh',
      'scripts/e2e-spec.sh',
    ],
    scope: 'full',
  },
  {
    row: 8,
    globs: ['apps/e2e/playwright.config.ts', 'apps/e2e/package.json', 'apps/e2e/tsconfig.json'],
    scope: 'full',
  },
  {
    row: 9,
    globs: [
      `apps/${APPS_GLOB}/Dockerfile`,
      `apps/${APPS_GLOB}/package.json`,
      `apps/${APPS_GLOB}/tsconfig*.json`,
      `apps/${APPS_GLOB}/*.config.*`,
      'apps/web/turbo.json',
      'apps/cms-admin/nginx*',
      'apps/cms-admin/index.html',
      `apps/${APPS_GLOB}/public/**`,
    ],
    scope: 'own-app',
  },
  {
    row: 10,
    globs: ['apps/cms-api/content/public-constants.json', 'apps/cms-api/content/schema.graphql'],
    scope: {
      'apps/cms-api/content/public-constants.json': [CMS_API, CMS_ADMIN, WEB],
      'apps/cms-api/content/schema.graphql': [CMS_API, WEB],
    },
  },
  {
    row: 11,
    globs: [
      'apps/cms-api/src/config/**',
      'apps/cms-api/prisma/**',
      'apps/cms-api/src/generated/**',
      'apps/cms-api/content/**',
      'apps/cms-api/backup/**',
    ],
    scope: [CMS_API],
  },
  {
    row: 12,
    globs: [
      'packages/form-commons/package.json',
      'packages/form-commons/*.config.*',
      'packages/form-commons/components.json',
      'packages/form-commons/src/styles/**',
    ],
    scope: [CMS_ADMIN, WEB],
  },
  { row: 13, globs: ['apps/**', 'packages/**'], scope: 'walk' },
  { row: 14, globs: ['**'], scope: 'full' },
];

export const IMPORT_RELATIONS: ReadonlySet<string> = new Set([
  'imports',
  'imports_from',
  're_exports',
  'dynamic_import',
]);

export const SUMMARY_MAX_LINES = 20;
export const PUBLIC_CONSTANTS_MODULE = 'apps/cms-api/src/contract';
export const GRAPHQL_MODULE = 'apps/cms-api/src/modules/graphql';
export const DEFAULT_BASE_BRANCH = 'develop';
export const E2E_SPEC_GLOB = 'apps/e2e/tests/*.e2e.spec.ts';
export const CMS_API_CONSTANTS_GLOB = '**/*.constants.ts';
export const CMS_API_FOLDER = 'apps/cms-api/';

export const GRAPH_JSON_PATH = 'graphify-out/graph.json';
export const MODULE_ROOTS_PATH = 'docs/modules/module-roots.txt';
export const FLOWS_FOLDER = 'docs/flows';
export const FLOW_FILE_NAME = 'FLOW.md';
export const E2E_FOLDER = 'apps/e2e';
export const E2E_TESTS_FOLDER = 'apps/e2e/tests';
export const GRAPHIFY_BINARY = 'graphify';
export const SPEC_RUNNER_SCRIPT = 'e2e:spec';

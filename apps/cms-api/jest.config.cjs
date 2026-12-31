// @ts-check
// These packages (and their dependencies) ship ES modules only and Jest runs CommonJS,
// so ts-jest (allowJs) compiles them instead of skipping node_modules.
// Names are pnpm store folder names: a scoped name uses '+' for '/'.
const ESM_ONLY_PACKAGES = [
  // sanitize-html
  'htmlparser2',
  'domhandler',
  'domutils',
  'domelementtype',
  'dom-serializer',
  'entities',
  // file-type
  'file-type',
  'strtok3',
  'token-types',
  'uint8array-extras',
  '@tokenizer\\+inflate',
  '@borewit\\+text-codec',
  // otplib
  'otplib',
  '@otplib\\+[a-z0-9-]+',
  '@scure\\+base',
  '@noble\\+hashes',
].join('|');

const transform = {
  '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }],
  [`node_modules/\\.pnpm/(${ESM_ONLY_PACKAGES})@.+\\.js$`]: [
    'ts-jest',
    { tsconfig: { allowJs: true, module: 'commonjs', target: 'es2022' }, diagnostics: false },
  ],
};

const transformIgnorePatterns = [
  `^(?!.*node_modules/\\.pnpm/(${ESM_ONLY_PACKAGES})@).*node_modules/`,
];

// Jest defaults NODE_ENV to 'test', which is not a cms-api node env (API-2).
process.env.NODE_ENV = 'development';

/** @type {import('jest').Config} */
module.exports = {
  projects: [
    {
      displayName: 'unit',
      testEnvironment: 'node',
      rootDir: __dirname,
      roots: ['<rootDir>/src', '<rootDir>/test/architecture'],
      testMatch: ['**/*.spec.ts'],
      transform,
      transformIgnorePatterns,
    },
    {
      displayName: 'integration',
      testEnvironment: 'node',
      rootDir: __dirname,
      roots: ['<rootDir>/test/integration'],
      testMatch: ['**/*.spec.ts'],
      globalSetup: '<rootDir>/test/integration/SharedPostgresStart.setup.ts',
      globalTeardown: '<rootDir>/test/integration/SharedPostgresStop.setup.ts',
      setupFilesAfterEnv: ['<rootDir>/test/integration/Jest.setup.ts'],
      transform,
      transformIgnorePatterns,
    },
  ],
};

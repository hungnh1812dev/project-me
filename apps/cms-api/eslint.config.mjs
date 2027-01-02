import baseEslint from '@abyss/base-config/eslint';
import globals from 'globals';

/**
 * Every module is used through its `index.ts` only. A regex matches a path
 * that goes below the module folder, so `../identity` passes and
 * `../identity/jwt.strategy` does not. Architecture specs read internals on
 * purpose and are exempt.
 */
const modulePath = (moduleName, unbannedFiles = []) => {
  const exceptions = unbannedFiles.map((file) => `${file}$`).join('|');
  const allowed = exceptions === '' ? '' : `(?!${exceptions})`;
  return `^(?:\\.{1,2}/)+(?:modules/)?${moduleName}/${allowed}.+`;
};

const DEEP_IMPORT_PATTERNS = {
  identity: '(^|/)identity/.+',
  // `access/management` is the facade of the management sub-folder.
  // `access/document-auth` is the facade of the document-auth part (not in
  // `index.ts`: identity imports that, and document-auth imports identity).
  // `access/domain/field-access/FieldProjection.rules` is not in the facade (it bypasses masking, see
  // FacadeReexports.architecture.spec.ts); module-edge specs say who may use it.
  access:
    '(^|/)access/(?!management$|document-auth$|domain/field-access/FieldProjection\\.rules$).+',
  // `KyselyContent.repository`, `ContentRowMapping.rules`, `ContentTree.entity`
  // (holds `rowToValues`) and `TreeLoader.adapter` are not in the facade for the same
  // reason: only the files the RecordSerializer architecture spec names use them.
  // `ContentDatabase.adapter` and `KyselyContentTransactionRunner.adapter` are adapters, which
  // no facade exports; `LAYER_EXCEPTIONS` names the repositories that may import them.
  'content-engine': modulePath('content-engine', [
    'adapters/ContentDatabase\\.adapter',
    'adapters/KyselyContent\\.repository',
    'adapters/KyselyContentTransactionRunner\\.adapter',
    'domain/ContentRowMapping\\.rules',
    'domain/ContentTree\\.entity',
    'adapters/TreeLoader\\.adapter',
  ]),
  documents: modulePath('documents'),
  graphql: modulePath('graphql'),
  media: modulePath('media'),
  reviewer: modulePath('reviewer'),
  'content-types': modulePath('content-types'),
  health: modulePath('health'),
  'security-audit': modulePath('security-audit'),
};

const moduleNames = Object.keys(DEEP_IMPORT_PATTERNS);

const deepImportBan = (bannedModules) => ({
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: bannedModules.map((moduleName) => ({
          regex: DEEP_IMPORT_PATTERNS[moduleName],
          message: `Import from the ${moduleName} module's index.ts, not from its internals.`,
        })),
      },
    ],
  },
});

/** Unit conversions live in `Time.constants.ts`; 1000 in other constants files is a ms/s factor. */
const timeConversionLiteralBan = {
  files: ['src/**/*.constants.ts'],
  ignores: ['src/common/constants/Time.constants.ts'],
  rules: {
    'no-restricted-syntax': [
      'error',
      {
        selector: 'Literal[value=1000]',
        message: 'Compose a unit from common/constants/Time.constants.ts instead of writing 1000.',
      },
    ],
  },
};

export default [
  ...baseEslint({
    tsconfigRootDir: import.meta.dirname,
    ignores: ['src/generated/**'],
    fileNames: {
      frameworkFileNames: ['index.ts', 'main.ts'],
      isWordRequired: true,
      testSuffixes: ['spec'],
    },
  }),
  { languageOptions: { globals: globals.node } },
  timeConversionLiteralBan,
  {
    files: ['src/**/*.ts'],
    // reason: src/contract reads `*.constants.ts` files directly, by design (Q-A4).
    ignores: ['src/modules/**', 'src/contract/**'],
    ...deepImportBan(moduleNames),
  },
  ...moduleNames.map((ownName) => ({
    files: [`src/modules/${ownName}/**/*.ts`],
    ...deepImportBan(moduleNames.filter((name) => name !== ownName)),
  })),
];

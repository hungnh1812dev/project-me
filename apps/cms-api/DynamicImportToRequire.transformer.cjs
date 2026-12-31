// Prisma's generated client loads its query compiler with `await import('<literal>')`. Without
// --experimental-vm-modules (which would load the ESM-only packages as real ESM and break their
// CommonJS callers) Jest refuses a dynamic import, so each one becomes a require().
const { TsJestTransformer } = require('ts-jest');

const DYNAMIC_IMPORT_OF_LITERAL = /\bimport\((['"][^'"]+['"])\)/g;

module.exports = {
  createTransformer(options) {
    const tsJest = new TsJestTransformer(options);
    return {
      ...tsJest,
      getCacheKey: (...args) => `dynamic-import-to-require:${tsJest.getCacheKey(...args)}`,
      process(sourceText, sourcePath, transformOptions) {
        const output = tsJest.process(sourceText, sourcePath, transformOptions);
        return {
          ...output,
          code: output.code.replace(
            DYNAMIC_IMPORT_OF_LITERAL,
            'Promise.resolve().then(() => require($1))',
          ),
        };
      },
    };
  },
};

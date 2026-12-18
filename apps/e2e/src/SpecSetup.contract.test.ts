import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const TESTS_DIR = new URL('../tests/', import.meta.url);
const SPEC_FILE = /\.e2e\.spec\.ts$/;
const SETUP_IMPORT = "import { declareSpecSetup } from '../src/SpecSetup.fixture';";
const SETUP_CALL = /^declareSpecSetup\(\{ limited: (true|false) \}\);$/gm;
const ANY_SETUP_CALL = /declareSpecSetup\s*\(/g;
const SPEC_IMPORT = /from\s+['"](\.\.?\/[^'"]*\.spec)['"]/;

const specs = readdirSync(TESTS_DIR)
  .filter((name) => SPEC_FILE.test(name))
  .sort()
  .map((name) => ({ name, text: readFileSync(new URL(name, TESTS_DIR), 'utf8') }));

await describe('every e2e spec declares its setup', () => {
  void it('finds the spec files', () => {
    assert.ok(specs.length > 100, `only ${specs.length} spec files found`);
  });

  for (const { name, text } of specs) {
    void it(`${name} imports and calls declareSpecSetup exactly once with a literal limited flag`, () => {
      assert.equal(
        text.split('\n').includes(SETUP_IMPORT),
        true,
        'add the import from ../src/SpecSetup.fixture',
      );
      const calls = [...text.matchAll(ANY_SETUP_CALL)];
      const declared = [...text.matchAll(SETUP_CALL)];
      assert.equal(calls.length, 1, 'call declareSpecSetup once');
      assert.equal(
        declared.length,
        1,
        'declare it at the top level as declareSpecSetup({ limited: true|false });',
      );
    });

    void it(`${name} does not import another spec`, () => {
      assert.equal(
        SPEC_IMPORT.test(text),
        false,
        'a spec must not depend on another spec; move the shared data into src/ and create it in this spec',
      );
    });
  }
});

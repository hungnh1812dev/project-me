import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { envSchema } from './Env.schema';

const ENV_EXAMPLE_PATH = join(__dirname, '..', '..', '.env.example');

/** Keys of the removed owner CLI; the setup route is the only way to create an owner. */
const REMOVED_OWNER_ENV_KEYS = ['OWNER_EMAIL', 'OWNER_DISPLAY_NAME'];

const ASSIGNMENT_LINE = /^([A-Z][A-Z0-9_]*)=/;

function exampleKeys(): string[] {
  return readFileSync(ENV_EXAMPLE_PATH, 'utf8')
    .split('\n')
    .flatMap((line) => ASSIGNMENT_LINE.exec(line)?.[1] ?? []);
}

describe('.env.example parity with envSchema', () => {
  const documented = exampleKeys();
  const schemaKeys = Object.keys(envSchema.shape);

  it('documents every schema key', () => {
    expect(schemaKeys.filter((key) => !documented.includes(key))).toEqual([]);
  });

  it('documents no key the schema does not know', () => {
    const unknown = documented.filter((key) => !schemaKeys.includes(key));
    expect(unknown).toEqual([]);
  });

  it('lists each key once', () => {
    const repeated = documented.filter((key, index) => documented.indexOf(key) !== index);
    expect(repeated).toEqual([]);
  });

  it('documents none of the removed owner CLI keys', () => {
    for (const key of REMOVED_OWNER_ENV_KEYS) {
      expect(schemaKeys).not.toContain(key);
      expect(documented).not.toContain(key);
    }
  });
});

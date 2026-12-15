import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { parseSpecTags } from './AffectedSpecs.rules.ts';
import { GROUP_TAG_PREFIX, SERIAL_TAG, SPEC_GROUPS } from './E2e.constants.ts';

const TESTS_DIR = new URL('../tests/', import.meta.url);
const FLOWS_DIR = new URL('../../../docs/flows/', import.meta.url);
const APPS_DIR = new URL('../../../docs/apps/', import.meta.url);
const SPEC_FILE_SUFFIX = '.e2e.spec.ts';
/** Tags that name a run set, not a docs folder. */
const SUITE_TAGS = ['smoke', SERIAL_TAG.slice(1)];
const MIN_SPECS_PER_GROUP = 2;
/** `API_PATHS.AUTH` keys that change a stored account's credentials; a spec naming one carries `@serial`. */
const CREDENTIAL_AUTH_KEYS = [
  'TWO_FACTOR_TOTP_SETUP',
  'TWO_FACTOR_ENABLE',
  'TWO_FACTOR_DISABLE',
  'PASSWORD_RESET',
  'REQUEST_OTP',
];

function isGroupTag(tag: string): boolean {
  return tag.startsWith(GROUP_TAG_PREFIX);
}
function folderNames(dir: URL): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

await describe('e2e spec tags', () => {
  const appNames = folderNames(APPS_DIR);
  const knownNames = new Set([...appNames, ...folderNames(FLOWS_DIR), ...SUITE_TAGS]);
  const specFiles = readdirSync(TESTS_DIR).filter((name) => name.endsWith(SPEC_FILE_SUFFIX));

  void it('finds the specs and the docs folders', () => {
    assert.ok(specFiles.length > 0, 'no *.e2e.spec.ts file found');
    assert.ok(appNames.length > 0, 'no folder in docs/apps');
  });

  for (const file of specFiles) {
    void it(`${file} carries an app tag and only tags that name a docs/apps or docs/flows folder`, () => {
      const lists = parseSpecTags(readFileSync(new URL(file, TESTS_DIR), 'utf8'));
      assert.ok(lists.length > 0, `${file}: no tag option`);
      for (const tags of lists) {
        const names = tags.filter((tag) => !isGroupTag(tag)).map((tag) => tag.slice(1));
        for (const name of names) {
          assert.ok(
            knownNames.has(name),
            `${file}: tag @${name} names no folder in docs/apps or docs/flows`,
          );
        }
        assert.ok(
          names.some((name) => appNames.includes(name)),
          `${file}: a tag option has no app tag (${appNames.map((app) => `@${app}`).join(', ')})`,
        );
      }
    });
  }

  void it('every group has a positive integer workers value', () => {
    for (const [name, group] of Object.entries(SPEC_GROUPS)) {
      assert.ok(
        Number.isInteger(group.workers) && group.workers > 0,
        `SPEC_GROUPS ${name}: workers ${group.workers} is not a positive integer`,
      );
    }
  });

  const filesByGroup = new Map<string, Set<string>>();
  for (const file of specFiles) {
    const tags = parseSpecTags(readFileSync(new URL(file, TESTS_DIR), 'utf8')).flat();
    const groupTags = [...new Set(tags.filter(isGroupTag))];
    void it(`${file} has at most one group tag, a registered one, and no @serial next to it`, () => {
      assert.ok(
        groupTags.length <= 1,
        `${file}: more than one group tag (${groupTags.join(', ')})`,
      );
      for (const tag of groupTags) {
        assert.ok(
          Object.hasOwn(SPEC_GROUPS, tag.slice(GROUP_TAG_PREFIX.length)),
          `${file}: tag ${tag} names no SPEC_GROUPS key (${Object.keys(SPEC_GROUPS).join(', ')})`,
        );
        assert.ok(!tags.includes(SERIAL_TAG), `${file}: tag ${tag} next to ${SERIAL_TAG}`);
      }
    });
    void it(`${file} carries ${SERIAL_TAG} when it uses a credential-changing auth route`, () => {
      const source = readFileSync(new URL(file, TESTS_DIR), 'utf8');
      for (const key of CREDENTIAL_AUTH_KEYS) {
        if (source.includes(`API_PATHS.AUTH.${key}`)) {
          assert.ok(
            tags.includes(SERIAL_TAG),
            `${file}: uses API_PATHS.AUTH.${key} without ${SERIAL_TAG}`,
          );
        }
      }
    });
    for (const tag of groupTags) {
      const name = tag.slice(GROUP_TAG_PREFIX.length);
      filesByGroup.set(name, (filesByGroup.get(name) ?? new Set()).add(file));
    }
  }

  void it(`every group is used by at least ${MIN_SPECS_PER_GROUP} spec files`, () => {
    for (const name of Object.keys(SPEC_GROUPS)) {
      const used = filesByGroup.get(name)?.size ?? 0;
      assert.ok(
        used >= MIN_SPECS_PER_GROUP,
        `SPEC_GROUPS ${name}: used by ${used} spec file(s), needs ${MIN_SPECS_PER_GROUP} (tag ${GROUP_TAG_PREFIX}${name})`,
      );
    }
  });
});

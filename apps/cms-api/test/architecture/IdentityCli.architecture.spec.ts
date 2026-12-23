import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { listSourceFiles, reachedFilesOf } from './ImportGraph.analyzer';
import { SRC_ROOT } from './SourcePaths.constants';

/**
 * SPEC D1 / D17 (SEC-AU5 S6): the smoke seed use case
 * (`application/owner-setup/SeedAccount.service.ts`) is not part of the app graph. No
 * file outside `modules/identity/cli/` imports or re-exports it or anything
 * else under `cli/` (its wiring builds the service), the identity facade included.
 */
const CLI_DIRECTORY = join('modules', 'identity', 'cli') + '/';
const PROTECTED_FILE = join(
  'modules',
  'identity',
  'application',
  'owner-setup',
  'SeedAccount.service.ts',
);
const OWNER_BOOTSTRAP_FILE = join(
  'modules',
  'identity',
  'application',
  'owner-setup',
  'OwnerBootstrap.service.ts',
);

function findOutsideReachers(root: string, protectedFile: string): string[] {
  return listSourceFiles(root)
    .filter(({ file }) => !file.startsWith(CLI_DIRECTORY))
    .filter((source) => {
      const reached = [...reachedFilesOf(root, source)];
      return (
        reached.includes(protectedFile) || reached.some((file) => file.startsWith(CLI_DIRECTORY))
      );
    })
    .map(({ file }) => file);
}

/** Files under `cli/` that reach `protectedFile`; the setup route is the only owner path (OS-1). */
function findCliReachers(root: string, protectedFile: string): string[] {
  return listSourceFiles(root)
    .filter(({ file }) => file.startsWith(CLI_DIRECTORY))
    .filter((source) => reachedFilesOf(root, source).has(protectedFile))
    .map(({ file }) => file);
}

describe('smoke seed CLI stays out of the app graph (S6)', () => {
  it('scans the source tree and the file the rule protects', () => {
    const all = listSourceFiles(SRC_ROOT).map(({ file }) => file);
    expect(all).toContain(PROTECTED_FILE);
  });

  it('no source file outside identity/cli reaches SeedAccount.service.ts', () => {
    expect(findOutsideReachers(SRC_ROOT, PROTECTED_FILE)).toEqual([]);
  });

  describe('the guard itself', () => {
    let root: string;
    const write = (file: string, text: string) => {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), text);
    };

    beforeEach(() => {
      root = mkdtempSync(join(tmpdir(), 'identity-cli-'));
      write(PROTECTED_FILE, 'export const SeedAccountService = 1;');
    });
    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('fails on a direct import and on a facade re-export', () => {
      write(
        'modules/identity/index.ts',
        "export { SeedAccountService } from './application/owner-setup/SeedAccount.service';",
      );
      write(
        'modules/graphql/resolver.ts',
        "import { SeedAccountService } from '../identity/application/owner-setup/SeedAccount.service';",
      );
      expect(findOutsideReachers(root, PROTECTED_FILE).sort()).toEqual([
        'modules/graphql/resolver.ts',
        'modules/identity/index.ts',
      ]);
    });

    it('fails on an indirect path through the cli wiring', () => {
      write('modules/identity/cli/IdentityCli.setup.ts', 'export const x = 1;');
      write('modules/identity/index.ts', "export { x } from './cli/IdentityCli.setup';");
      expect(findOutsideReachers(root, PROTECTED_FILE)).toEqual(['modules/identity/index.ts']);
    });

    it('passes when only cli files use it', () => {
      write(
        'modules/identity/cli/other.ts',
        "import { SeedAccountService } from '../application/owner-setup/SeedAccount.service';",
      );
      expect(findOutsideReachers(root, PROTECTED_FILE)).toEqual([]);
    });
  });
});

describe('no CLI creates an owner (OS-1)', () => {
  it('scans the file the rule protects', () => {
    const all = listSourceFiles(SRC_ROOT).map(({ file }) => file);
    expect(all).toContain(OWNER_BOOTSTRAP_FILE);
  });

  it('no file under identity/cli reaches OwnerBootstrap.service.ts', () => {
    expect(findCliReachers(SRC_ROOT, OWNER_BOOTSTRAP_FILE)).toEqual([]);
  });

  describe('the guard itself', () => {
    let root: string;
    const write = (file: string, text: string) => {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), text);
    };

    beforeEach(() => {
      root = mkdtempSync(join(tmpdir(), 'identity-cli-owner-'));
      write(OWNER_BOOTSTRAP_FILE, 'export const OwnerBootstrapService = 1;');
    });
    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('fails on a cli file that imports it', () => {
      write(
        'modules/identity/cli/Fake.command.ts',
        "import { OwnerBootstrapService } from '../application/owner-setup/OwnerBootstrap.service';",
      );
      expect(findCliReachers(root, OWNER_BOOTSTRAP_FILE)).toEqual([
        'modules/identity/cli/Fake.command.ts',
      ]);
    });

    it('passes when only non-cli files use it', () => {
      write(
        'modules/identity/Identity.module.ts',
        "import { OwnerBootstrapService } from './application/owner-setup/OwnerBootstrap.service';",
      );
      expect(findCliReachers(root, OWNER_BOOTSTRAP_FILE)).toEqual([]);
    });
  });
});

import { test } from '@playwright/test';

import { declareBrowserCoverage } from './Coverage.fixture';
import { resetRateLimits, restoreRunSnapshot } from './SpecState.client';

export interface SpecSetup {
  /** The spec calls a real API rate limit: its counters are reset before the spec runs. */
  limited: boolean;
}

/** Cleanups registered by the running spec; the scope says when they run. */
type OwnedScope = 'test' | 'spec';
interface OwnedCleanup {
  scope: OwnedScope;
  cleanup: () => Promise<void>;
}

let owned: OwnedCleanup[] = [];

/**
 * Registers data the spec created, so it is removed when its scope ends: `test` after
 * the current test (also when it fails), `spec` after the last test of the file.
 * Cleanups run in reverse order of registration, so dependants go before their parents.
 */
export function ownData(scope: OwnedScope, cleanup: () => Promise<void>): void {
  owned.push({ scope, cleanup });
}

async function runOwned(scope: OwnedScope): Promise<void> {
  const mine = owned.filter((entry) => entry.scope === scope).reverse();
  owned = owned.filter((entry) => entry.scope !== scope);
  for (const entry of mine) {
    await entry.cleanup();
  }
}

/**
 * Call once at the top of a spec file. The file starts from the run snapshot (a clean
 * database and storage, set up once per run), with the rate limits reset if the spec
 * needs them. Data a test creates is registered with `ownData`.
 */
export function declareSpecSetup(setup: SpecSetup): void {
  declareBrowserCoverage();
  test.beforeAll(async () => {
    await restoreRunSnapshot();
    if (setup.limited) await resetRateLimits();
  });
  test.afterEach(async () => {
    await runOwned('test');
  });
  test.afterAll(async () => {
    await runOwned('spec');
  });
}

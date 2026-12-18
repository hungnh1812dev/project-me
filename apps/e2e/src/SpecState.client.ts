import { API_PATHS, apiUrl } from './Api.endpoints';
import { HTTP } from './E2e.constants';
import { restoreSnapshotScript } from './SmokeDatabase.client';

/**
 * Run-level state the specs start from: the snapshot taken when the run starts
 * (scripts/e2e-snapshot.sh) and the rate-limit reset of cms-api (test stacks only).
 */

/** Puts the database (and the dev stack's media folder) back to the run snapshot. */
export function restoreRunSnapshot(): Promise<void> {
  restoreSnapshotScript();
  return Promise.resolve();
}

/** Resets the in-memory rate-limit counters of cms-api (served on test stacks only). */
export async function resetRateLimits(): Promise<void> {
  const response = await fetch(apiUrl(API_PATHS.TEST_SUPPORT_RESET_RATE_LIMITS), {
    method: 'POST',
  });
  if (response.status !== HTTP.NO_CONTENT) {
    throw new Error(
      `resetRateLimits: expected ${HTTP.NO_CONTENT}, got ${response.status} (is the stack a test stack with ALLOW_LOGIN_RATE_LIMIT_OVERRIDE=smoke?)`,
    );
  }
}

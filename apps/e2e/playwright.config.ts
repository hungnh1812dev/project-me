import { defineConfig, devices } from '@playwright/test';

import {
  CI_RETRIES,
  EXPECT_TIMEOUT_MS,
  SLOW_SPEC_COUNT,
  SLOW_SPEC_THRESHOLD_MS,
} from './src/E2e.constants';
import { e2eEnv } from './src/E2e.env';

// One project, one worker: the specs run in file order. Which specs a change needs is
// chosen outside Playwright (scripts/e2e-affected/select.mjs), so no tags or projects here.
export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  forbidOnly: e2eEnv.ci,
  retries: e2eEnv.ci ? CI_RETRIES : 0,
  reporter: [['list'], ...(e2eEnv.ci ? [['github'] as const] : []), ['html', { open: 'never' }]],
  reportSlowTests: { max: SLOW_SPEC_COUNT, threshold: SLOW_SPEC_THRESHOLD_MS },
  expect: { timeout: EXPECT_TIMEOUT_MS },
  use: {
    baseURL: e2eEnv.adminUrl,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});

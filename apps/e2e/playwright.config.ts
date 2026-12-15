import { defineConfig, devices } from '@playwright/test';

import {
  CI_RETRIES,
  E2E_PROJECTS,
  EXPECT_TIMEOUT_MS,
  SERIAL_TAG,
  SERIAL_WORKERS,
  SLOW_SPEC_COUNT,
  SLOW_SPEC_THRESHOLD_MS,
} from './src/E2e.constants';
import { e2eEnv } from './src/E2e.env';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: e2eEnv.workers,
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
      name: E2E_PROJECTS.PARALLEL,
      grepInvert: new RegExp(SERIAL_TAG),
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: E2E_PROJECTS.SERIAL,
      grep: new RegExp(SERIAL_TAG),
      workers: SERIAL_WORKERS,
      dependencies: [E2E_PROJECTS.PARALLEL],
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});

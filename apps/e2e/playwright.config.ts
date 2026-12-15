import { defineConfig, devices } from '@playwright/test';

import {
  CI_RETRIES,
  E2E_PROJECTS,
  EXPECT_TIMEOUT_MS,
  GROUP_PROJECT_PREFIX,
  GROUP_TAG_PREFIX,
  SERIAL_TAG,
  SERIAL_WORKERS,
  SLOW_SPEC_COUNT,
  SLOW_SPEC_THRESHOLD_MS,
  SPEC_GROUPS,
} from './src/E2e.constants';
import { e2eEnv } from './src/E2e.env';

const groupProjects = Object.entries(SPEC_GROUPS).map(([name, { workers }]) => ({
  name: `${GROUP_PROJECT_PREFIX}${name}`,
  grep: new RegExp(`${GROUP_TAG_PREFIX}${name}(?![\\w-])`),
  workers,
  use: { ...devices['Desktop Chrome'] },
}));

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
      grepInvert: new RegExp(`${SERIAL_TAG}|${GROUP_TAG_PREFIX}`),
      use: { ...devices['Desktop Chrome'] },
    },
    ...groupProjects,
    {
      name: E2E_PROJECTS.SERIAL,
      grep: new RegExp(SERIAL_TAG),
      workers: SERIAL_WORKERS,
      dependencies: [E2E_PROJECTS.PARALLEL, ...groupProjects.map((project) => project.name)],
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});

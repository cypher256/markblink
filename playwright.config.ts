import { defineConfig } from '@playwright/test'

const isShared = Boolean(process.env.CI)

export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  // Only limits. A busy computer can stand still for half a minute, which is not a failure.
  timeout: 120_000,
  expect: { timeout: 45_000 },
  // A shared computer may fail a test for reasons of its own, and three times in a row only a mistake
  // does. A test that had to run again is named in the summary, because it may still hide one.
  retries: isShared ? 2 : 0,
  reporter: isShared ? [['list'], ['github']] : 'list',
  use: { trace: isShared ? 'retain-on-failure' : 'off' },
})

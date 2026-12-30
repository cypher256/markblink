import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  // Only limits. A busy computer can stand still for half a minute, which is not a failure.
  timeout: 120_000,
  expect: { timeout: 45_000 },
  reporter: 'list',
  use: { trace: process.env.CI ? 'retain-on-failure' : 'off' },
})

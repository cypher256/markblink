import { defineConfig } from '@playwright/test'

const onCI = Boolean(process.env.CI)

export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  // Only limits. A shared computer can stand still for half a minute, which is not a failure.
  timeout: onCI ? 120_000 : 20_000,
  expect: { timeout: onCI ? 45_000 : 5_000 },
  reporter: 'list',
  use: { trace: onCI ? 'retain-on-failure' : 'off' },
})

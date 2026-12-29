import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  timeout: 20_000,
  reporter: 'list',
  use: { trace: process.env.CI ? 'retain-on-failure' : 'off' },
})

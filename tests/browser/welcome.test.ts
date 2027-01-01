import type { BrowserContext } from '@playwright/test'
import { background, expect, test } from './extension'

test('says when the extension is ready after the user allows files', async ({
  context,
  settings,
  file,
}) => {
  await settings.allowFiles(false)
  const page = await context.newPage()
  await page.goto(await file('a.md', '# A\n'))
  await page.waitForTimeout(500)
  await expect(page.locator('article')).toHaveCount(0)

  await page.goto(`chrome-extension://${settings.id}/welcome.html`)
  await expect(page.getByRole('button')).toBeVisible()
  await expect(page.locator('.switch')).toBeVisible()
  // What the first installation does when files are not allowed yet.
  await page.evaluate(() => chrome.storage.local.set({ waitingForFileAccess: true }))

  const ready = context.waitForEvent('page')
  await settings.allowFiles(true)
  await expect((await ready).locator('h1')).toBeVisible()
  await expect((await ready).getByRole('button')).toHaveCount(0)
})

const badge = async (context: BrowserContext) => {
  const worker = await background(context)
  return worker.evaluate(() => chrome.action.getBadgeText({}))
}

test('marks the button while files are not allowed', async ({ context, settings }) => {
  expect(await badge(context)).toBe('')
  await settings.allowFiles(false)
  await expect.poll(() => badge(context).catch(() => null)).toBe('!')
  await settings.allowFiles(true)
  await expect.poll(() => badge(context).catch(() => null)).toBe('')
})

test('opens the guide once more when Chrome starts again', async ({ context, settings }) => {
  await settings.allowFiles(false)
  await expect.poll(() => badge(context).catch(() => null)).toBe('!')
  const worker = await background(context)
  await worker.evaluate(() => chrome.storage.local.set({ waitingForFileAccess: true }))
  // Chrome cannot be restarted inside a test, so the event is sent by hand.
  const start = () => worker.evaluate(() => (chrome.runtime.onStartup as any).dispatch())
  const guides = () => context.pages().filter((page) => page.url().endsWith('/welcome.html')).length
  await start()
  await expect.poll(guides).toBe(1)
  await start()
  await new Promise((resolve) => setTimeout(resolve, 500))
  expect(guides()).toBe(1)
})

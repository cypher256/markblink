import type { Page } from '@playwright/test'
import { expect, test } from './extension'

test.use({ viewport: { width: 1900, height: 800 } })

const text = `# Title\n\n${'Words to fill a line of text. '.repeat(40)}\n`
const widthOf = (page: Page) =>
  page.locator('article p').evaluate((element) => element.getBoundingClientRect().width)
const setWidth = (page: Page, width: number) =>
  page.locator('.look-slider input').first().fill(String(width))

test('each document keeps its own width and sidebar', async ({ page, context, file }) => {
  const [a, b] = [await file('a.md', text), await file('b.md', text)]
  await page.goto(a)
  const sidebar = page.locator('.sidebar')
  await expect(sidebar).toBeVisible()
  await page.keyboard.press('Alt+Shift+S')
  await page.keyboard.press('Alt+Shift+L')
  await setWidth(page, 1200)
  await expect.poll(() => widthOf(page)).toBe(1200)

  // Leaves at once, before the change would be saved on its own.
  await page.goto(b)
  await expect(sidebar).toBeVisible()
  expect(await widthOf(page)).toBe(800)
  await page.goto(a)
  await expect(page.locator('article')).toBeVisible()
  await expect(sidebar).toBeHidden()
  expect(await widthOf(page)).toBe(1200)

  const other = await context.newPage()
  await other.goto(a)
  await expect.poll(() => widthOf(other)).toBe(1200)
})

test('one button uses the layout for the folder or for all', async ({ page, context, file }) => {
  const [a, b] = [await file('a.md', text), await file('b.md', text)]
  const other = await context.newPage()
  await other.goto(b)
  await page.bringToFront()
  await page.goto(a)
  await expect(page.locator('article')).toBeVisible()
  await page.keyboard.press('Alt+Shift+L')
  await setWidth(page, 1000)
  const [folder, all] = [0, 1].map((i) => page.locator('.look-share button').nth(i))
  await folder!.click()
  await expect(folder!).toBeDisabled()
  // A document that is already open follows, too.
  await expect.poll(() => widthOf(other)).toBe(1000)

  await setWidth(page, 600)
  await expect(folder!).toBeEnabled()
  await all!.click()
  await expect(all!).toBeDisabled()
  // The folder still has its own layout, until it equals the one for all.
  const worker = context.serviceWorkers()[0]!
  const kept = () => worker.evaluate(async () => Object.keys(await chrome.storage.local.get(null)))
  await expect.poll(kept).toHaveLength(2)
  await expect(folder!).toBeEnabled()
  await folder!.click()
  await expect.poll(kept).toEqual([])
  await expect.poll(() => widthOf(other)).toBe(600)
  await page.goto(new URL('../', a).href)
  await page.goto(a)
  await expect.poll(() => widthOf(page)).toBe(600)
})

test('the edge of the sidebar can be dragged', async ({ page, context, file }) => {
  const url = await file('a.md', text)
  await page.goto(url)
  const sidebar = page.locator('.sidebar')
  await expect(sidebar).toHaveCSS('width', '272px')
  await page.mouse.move(272, 400)
  await page.mouse.down()
  await page.mouse.move(400, 400, { steps: 5 })
  await page.mouse.up()
  await expect(sidebar).toHaveCSS('width', '400px')
  await page.locator('.sidebar-grip').press('ArrowLeft')
  await expect(sidebar).toHaveCSS('width', '384px')
  const worker = context.serviceWorkers()[0]!
  const saved = () =>
    worker.evaluate(async () => (await chrome.storage.sync.get('sidebarWidth')).sidebarWidth)
  await expect.poll(saved).toBe(384)
  await page.goto(url)
  await expect(sidebar).toHaveCSS('width', '384px')
  await page.locator('.sidebar-grip').dblclick()
  await expect(sidebar).toHaveCSS('width', '272px')
})

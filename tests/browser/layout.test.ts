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
  expect(await widthOf(page)).toBe(1012)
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

test('each document keeps its own theme, and a folder can have one', async ({ page, file }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  const [a, b] = [await file('a.md', text), await file('b.md', text)]
  const dark = 'rgb(20, 23, 28)'
  const background = (color: string) =>
    expect(page.locator('body')).toHaveCSS('background-color', color)
  await page.goto(a)
  await expect(page.locator('article')).toBeVisible()
  await page.keyboard.press('Alt+Shift+L')
  await page.locator('.look-panel input[name=markblink-theme]').last().check()
  await background(dark)

  // Leaves at once, before the change would be saved on its own.
  await page.goto(b)
  await expect(page.locator('article')).toBeVisible()
  await background('rgb(255, 255, 255)')
  await page.goto(a)
  await background(dark)

  await page.keyboard.press('Alt+Shift+L')
  await page.locator('.look-share button').first().click()
  await page.goto(b)
  await background(dark)
  // The list of the files in the folder looks the same.
  await page.goto(new URL('./', a).href)
  await expect(page.locator('article h1')).toBeVisible()
  await background(dark)
})

test('the edge of the sidebar can be dragged', async ({ page, context, file }) => {
  const url = await file('a.md', text)
  await page.goto(url)
  const sidebar = page.locator('.sidebar')
  await expect(sidebar).toHaveCSS('width', '300px')
  await page.mouse.move(300, 400)
  await page.mouse.down()
  await page.mouse.move(400, 400, { steps: 5 })
  await page.mouse.up()
  await expect(sidebar).toHaveCSS('width', '400px')
  await page.locator('.sidebar-grip').press('ArrowLeft')
  await expect(sidebar).toHaveCSS('width', '384px')
  await page.goto(url)
  await expect(sidebar).toHaveCSS('width', '384px')
  // A change from another tab must not pull the edge away from the reader.
  await page.mouse.move(384, 400)
  await page.mouse.down()
  await page.mouse.move(450, 400, { steps: 3 })
  await context
    .serviceWorkers()[0]!
    .evaluate(() => chrome.storage.sync.set({ font: 'serif', sidebarWidth: 320 }))
  await expect(page.locator('html')).toHaveAttribute('data-font', 'serif')
  await expect(sidebar).toHaveCSS('width', '450px')
  await page.mouse.up()
  await expect(sidebar).toHaveCSS('width', '450px')
  await page.locator('.sidebar-grip').dblclick()
  await expect(sidebar).toHaveCSS('width', '300px')
})

test('each document keeps its own width of the sidebar, from its edge or from the panel', async ({
  page,
  file,
}) => {
  const [a, b] = [await file('a.md', text), await file('b.md', text)]
  await page.goto(a)
  const sidebar = page.locator('.sidebar')
  const slider = page.locator('.look-slider', { has: page.locator('[max="560"]') })
  const width = (value: number) => expect(sidebar).toHaveCSS('width', `${value}px`)
  await width(300)
  await page.keyboard.press('Alt+Shift+L')
  await slider.locator('input').fill('400')
  await width(400)
  await expect(page.locator('.sidebar-grip')).toHaveAttribute('aria-valuenow', '400')
  // The panel follows the edge, and shows the width from before, too.
  await page.locator('.sidebar-grip').press('ArrowRight')
  await width(416)
  await expect(slider.locator('output')).toHaveText('416px')
  await expect(slider.locator('input')).toHaveValue('416')
  await page.locator('.look-footer button').first().click()
  await width(300)
  await page.locator('.look-footer button').first().click()
  await width(416)

  // Leaves at once, before the change would be saved on its own.
  await page.goto(b)
  await width(300)
  await page.goto(a)
  await width(416)
  await page.keyboard.press('Alt+Shift+L')
  await page.locator('.look-share button').first().click()
  await page.goto(b)
  await width(416)
})

test('the panel says what the defaults are, and goes back to each alone', async ({
  page,
  file,
}) => {
  await page.goto(await file('a.md', text))
  await expect(page.locator('article')).toBeVisible()
  await page.keyboard.press('Alt+Shift+L')
  const defaults = page.locator('.look-panel .look-default')
  const DEFAULT = /^(?:Default|デフォルト)$/
  await expect(defaults).toHaveText([DEFAULT, DEFAULT, DEFAULT, DEFAULT, DEFAULT])

  await setWidth(page, 1200)
  await page.locator('.look-panel input[name=markblink-theme]').last().check()
  await page.locator('.look-panel input[name=markblink-font]').last().check()
  await page.locator('.look-css summary').click()
  await page.locator('.look-css textarea').fill('h1 { color: teal }')
  // The theme, the text width, the sidebar width, the font and the reader's own CSS.
  await expect(defaults).toHaveText([/: ./, /: 1012px$/, DEFAULT, /: ./, /: ./])

  await defaults.nth(1).click()
  await expect(defaults.nth(1)).toHaveText(DEFAULT)
  await expect(page.locator('.look-slider input').first()).toHaveValue('1012')
  await expect.poll(() => widthOf(page)).toBe(1012)
  await defaults.first().click()
  await expect(page.locator('.look-panel input[name=markblink-theme]').first()).toBeChecked()
  // The others stay as they were, and nothing takes the reader's own work away.
  await expect(page.locator('html')).toHaveAttribute('data-font', 'mono')
  await expect(page.locator('.look-css textarea')).toHaveValue('h1 { color: teal }')
  await page.locator('.look-footer button').first().click()
  await page.locator('.look-footer button').first().click()
  await expect(page.locator('html')).toHaveAttribute('data-font', 'mono')
})

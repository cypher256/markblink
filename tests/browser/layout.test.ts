import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { BrowserContext, Page } from '@playwright/test'
import { background, expect, test } from './extension'

test.use({ viewport: { width: 1900, height: 800 } })

const text = `# Title\n\n${'Words to fill a line of text. '.repeat(40)}\n`
const widthOf = (page: Page) =>
  page.locator('article p').evaluate((element) => element.getBoundingClientRect().width)
const setWidth = (page: Page, width: number) =>
  page.locator('.look-slider input').first().fill(String(width))

const width = (page: Page, value: number) =>
  expect(page.locator('.sidebar')).toHaveCSS('width', `${value}px`)

/** Waits until Chrome has saved an entry with these values. */
const saved = (context: BrowserContext, values: Record<string, unknown>, since = 0) =>
  expect
    .poll(async () =>
      (await background(context)).evaluate(
        async ([values, since]) =>
          Object.values(await chrome.storage.local.get<Record<string, any>>(null)).some(
            (entry) =>
              entry?.time >= since &&
              Object.entries(values).every(([name, value]) => entry[name] === value),
          ),
        [values, since] as const,
      ),
    )
    .toBe(true)

/** Two projects beside each other. Gives the folder around them. */
async function projects(file: (name: string, content: string) => Promise<string>) {
  const root = new URL('.', await file('beside.txt', ''))
  const files = {
    'one/.git/HEAD': '',
    'one/top.md': text,
    'one/docs/a.md': text,
    'one/docs/b.md': text,
    'two/.git/HEAD': '',
    'two/c.md': text,
  }
  for (const [name, content] of Object.entries(files)) {
    const path = fileURLToPath(new URL(name, root))
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content)
  }
  return root
}

const pickTheme = (page: Page) =>
  page.locator('.look-panel input[name=markblink-theme]').last().check()
const themeOf = (page: Page, theme: string) =>
  expect(page.locator('html')).toHaveAttribute('data-theme', theme)
const openLook = async (page: Page) => {
  await expect(page.locator('article')).toBeVisible()
  await page.keyboard.press('Alt+Shift+L')
}

test('all documents of a tree have the same theme and width', async ({ page, context, file }) => {
  const root = await projects(file)
  const at = (name: string) => new URL(name, root).href
  await page.goto(at('one/docs/a.md'))
  await openLook(page)
  await setWidth(page, 1200)
  await pickTheme(page)
  await expect.poll(() => widthOf(page)).toBe(1200)

  // Leaves at once, before the change would be saved on its own.
  await page.goto(at('one/docs/b.md'))
  await expect.poll(() => widthOf(page)).toBe(1200)
  await themeOf(page, 'dark')
  await saved(context, { textWidth: 1200, theme: 'dark' })
  // The list of the files in the folder looks the same.
  await page.goto(at('one/docs/'))
  await expect(page.locator('article h1')).toBeVisible()
  await themeOf(page, 'dark')

  // Also in other tabs, but not in another project.
  const [same, different] = [await context.newPage(), await context.newPage()]
  await same.goto(at('one/top.md'))
  await expect.poll(() => widthOf(same)).toBe(1200)
  await themeOf(same, 'dark')
  await different.goto(at('two/c.md'))
  await expect.poll(() => widthOf(different)).toBe(1012)
  await themeOf(different, 'auto')

  // Another tab that is open follows, and one that is elsewhere finds it when it comes back.
  await page.goto(at('one/docs/a.md'))
  await openLook(page)
  await page.goto('about:blank')
  await openLook(same)
  await setWidth(same, 900)
  await saved(context, { textWidth: 900 })
  await page.goto(at('one/docs/a.md'))
  await expect.poll(() => widthOf(page)).toBe(900)
  await openLook(page)
  await setWidth(page, 800)
  await expect.poll(() => widthOf(same)).toBe(800)
  await expect.poll(() => widthOf(different)).toBe(1012)
})

test('a tree with two projects looks the same everywhere', async ({ page, context, file }) => {
  const root = await projects(file)
  const at = (name: string) => new URL(name, root).href
  const other = await context.newPage()
  await other.goto(at('two/c.md'))
  await openLook(other)
  await setWidth(other, 700)
  await saved(context, { textWidth: 700 })

  await page.bringToFront()
  await page.goto(at('one/top.md'))
  await expect.poll(() => widthOf(page)).toBe(1012)
  await page.locator('.sidebar-tabs button').nth(1).click()
  await page.locator('.tree-head .text-button').click()
  await page.locator('.tree summary').filter({ hasText: 'two' }).click()
  await page.locator('.tree li > a').filter({ hasText: 'c.md' }).click()
  await expect(page).toHaveURL(/two\/c\.md$/)
  await expect.poll(() => widthOf(page)).toBe(1012)
  // What is chosen there counts for that project, and for this tree.
  await openLook(page)
  await pickTheme(page)
  await themeOf(other, 'dark')
  await expect.poll(() => widthOf(other)).toBe(1012)
  await page.locator('.tree li > a').filter({ hasText: 'top.md' }).click()
  await expect(page).toHaveURL(/top\.md$/)
  await themeOf(page, 'dark')
})

test('a project remembers whether its sidebar is open', async ({ page, context, file }) => {
  const root = await projects(file)
  const at = (name: string) => new URL(name, root).href
  const sidebar = page.locator('.sidebar')
  await page.goto(at('one/docs/a.md'))
  await expect(sidebar).toBeVisible()
  const open = await context.newPage()
  await open.goto(at('one/docs/a.md'))
  await expect(open.locator('.sidebar')).toBeVisible()

  await page.bringToFront()
  await page.keyboard.press('Alt+Shift+S')
  await expect(sidebar).toBeHidden()
  await saved(context, { sidebar: false })
  await page.goto(at('one/docs/b.md'))
  await expect(page.locator('article')).toBeVisible()
  await expect(sidebar).toBeHidden()
  const other = await context.newPage()
  await other.goto(at('one/top.md'))
  await expect(other.locator('article')).toBeVisible()
  await expect(other.locator('.sidebar')).toBeHidden()
  await other.goto(at('two/c.md'))
  await expect(other.locator('.sidebar')).toBeVisible()
  // Nobody takes it away from a reader who has it open.
  await expect(open.locator('.sidebar')).toBeVisible()
  await open.goto(at('one/docs/b.md'))
  await expect(open.locator('.sidebar')).toBeVisible()
})

test('a button uses the layout for all projects', async ({ page, context, file }) => {
  const root = await projects(file)
  const at = (name: string) => new URL(name, root).href
  const other = await context.newPage()
  await other.goto(at('two/c.md'))
  await openLook(other)
  await setWidth(other, 700)
  await other.locator('.sidebar-grip').press('ArrowRight')
  await width(other, 336)
  await saved(context, { textWidth: 700, sidebarWidth: 336 })

  await page.bringToFront()
  await page.goto(at('one/docs/a.md'))
  await openLook(page)
  await setWidth(page, 900)
  await pickTheme(page)
  const button = page.locator('.look-share button')
  await button.click()
  await expect(button).toBeDisabled()
  await expect.poll(() => widthOf(other)).toBe(900)
  await themeOf(other, 'dark')
  await width(other, 336)
  // What is chosen later in one project differs again.
  await setWidth(other, 800)
  await expect.poll(() => widthOf(other)).toBe(800)
  await saved(context, { textWidth: 800 })
  await expect.poll(() => widthOf(page)).toBe(900)
  await setWidth(page, 950)
  await expect(button).toBeEnabled()
})

test('the edge of the sidebar can be dragged', async ({ page, context, file }) => {
  const url = await file('a.md', text)
  await page.goto(url)
  const sidebar = page.locator('.sidebar')
  await expect(sidebar).toHaveCSS('width', '320px')
  await page.mouse.move(320, 400)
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
  await (
    await background(context)
  ).evaluate(() => chrome.storage.sync.set({ font: 'serif', sidebarWidth: 350 }))
  await expect(page.locator('html')).toHaveAttribute('data-font', 'serif')
  await expect(sidebar).toHaveCSS('width', '450px')
  await page.mouse.up()
  await expect(sidebar).toHaveCSS('width', '450px')
  await page.locator('.sidebar-grip').dblclick()
  await expect(sidebar).toHaveCSS('width', '320px')
})

test('the panel and the edge of the sidebar follow each other', async ({ page, file }) => {
  await page.goto(await file('a.md', text))
  const slider = page.locator('.look-slider', { has: page.locator('[max="560"]') })
  await width(page, 320)
  await page.keyboard.press('Alt+Shift+L')
  await slider.locator('input').fill('400')
  await width(page, 400)
  await expect(page.locator('.sidebar-grip')).toHaveAttribute('aria-valuenow', '400')
  await page.locator('.sidebar-grip').press('ArrowRight')
  await width(page, 416)
  await expect(slider.locator('output')).toHaveText('416px')
  await expect(slider.locator('input')).toHaveValue('416')
  // The panel shows the width while the edge is still being dragged.
  await page.mouse.move(416, 400)
  await page.mouse.down()
  await page.mouse.move(450, 400, { steps: 3 })
  await expect(slider.locator('output')).toHaveText('450px')
  await expect(slider.locator('input')).toHaveValue('450')
  await page.mouse.move(420, 400)
  await expect(slider.locator('output')).toHaveText('420px')
  await page.mouse.up()
  await width(page, 420)
  // Looking at the width from before does not choose it.
  await page.locator('.look-footer button').first().click()
  await width(page, 320)
  await page.reload()
  await width(page, 420)
})

test('the sidebar stays as wide as it is while the tab shows the same tree', async ({
  page,
  context,
  file,
}) => {
  const root = await projects(file)
  const at = (name: string) => new URL(name, root).href
  const pick = (name: string) => page.locator('.tree li > a').filter({ hasText: name }).click()
  await page.goto(at('one/docs/a.md'))
  await page.locator('.sidebar-tabs button').nth(1).click()
  await pick('b.md')
  await expect(page).toHaveURL(/b\.md$/)
  await page.locator('.sidebar-grip').press('ArrowRight')
  await width(page, 336)

  // Whatever is chosen in the tree.
  await pick('top.md')
  await expect(page).toHaveURL(/top\.md$/)
  await width(page, 336)

  // Up and down, and then into another project.
  await page.locator('.tree-head .text-button').click()
  await width(page, 336)
  await page.locator('.tree summary').filter({ hasText: 'two' }).click()
  await pick('c.md')
  await expect(page).toHaveURL(/two\/c\.md$/)
  await width(page, 336)
  await page.locator('.tree li').filter({ hasText: 'two' }).locator('.tree-top').first().click()
  await width(page, 336)

  // Another tab begins with what its project had, and changes nothing in this one.
  const other = await context.newPage()
  await other.goto(at('one/docs/a.md'))
  await width(other, 336)
  // Nor does an open sidebar stay open in another tree that has it closed.
  const third = await context.newPage()
  await third.goto(at('two/c.md'))
  await expect(third.locator('.sidebar')).toBeVisible()
  await third.keyboard.press('Alt+Shift+S')
  await expect(third.locator('.sidebar')).toBeHidden()
  await saved(context, { sidebar: false })
  await other.goto(at('two/c.md'))
  await expect(other.locator('article')).toBeVisible()
  await expect(other.locator('.sidebar')).toBeHidden()
  await other.keyboard.press('Alt+Shift+S')
  await width(other, 320)
  await other.locator('.sidebar-grip').press('ArrowLeft')
  await width(other, 304)
  await saved(context, { sidebarWidth: 304 })
  await width(page, 336)
  // Back in the first project, whose tree this tab did not show.
  await other.goto(at('one/top.md'))
  await width(other, 336)
})

test('the panel leads to the help on opening files with a double-click', async ({ page, file }) => {
  await page.goto(await file('a.md', text))
  await expect(page.locator('article')).toBeVisible()
  await page.keyboard.press('Alt+Shift+L')
  const help = page.locator('.look-panel').getByRole('link')
  await expect(help).toHaveAttribute('href', /^https:\/\/github\.com\/cypher256\/markblink\/.+#/)
  await expect(help).toHaveAttribute('target', '_blank')
  await expect(help).toHaveAttribute('rel', 'noreferrer')
})

test('the panel says what the defaults are, and goes back to each alone', async ({
  page,
  file,
}) => {
  await page.goto(await file('a.md', text))
  await expect(page.locator('article')).toBeVisible()
  await page.keyboard.press('Alt+Shift+L')
  const defaults = page.locator('.look-panel .look-default')
  const resets = page.locator('.look-panel .reset-button')
  const DEFAULT = /^(?:Default|デフォルト)$/
  await expect(defaults).toHaveText([DEFAULT, DEFAULT, DEFAULT, DEFAULT, DEFAULT])

  await setWidth(page, 1200)
  await page.locator('.look-panel input[name=markblink-theme]').last().check()
  await page.locator('.look-panel input[name=markblink-font]').last().check()
  await page.locator('.look-css summary').click()
  await page.locator('.look-css textarea').fill('h1 { color: teal }')
  // The theme, the text width, the sidebar width, the font and the reader's own CSS.
  await expect(defaults).toHaveText([/: ./, /: 1012px$/, DEFAULT, /: ./, /: ./])

  // Only what has been changed can go back.
  const areVisible = () =>
    resets.evaluateAll((all) => all.map((one) => one.checkVisibility({ visibilityProperty: true })))
  expect(await areVisible()).toEqual([true, true, false, true])

  await resets.nth(1).click()
  await expect(defaults.nth(1)).toHaveText(DEFAULT)
  await expect(page.locator('.look-slider input').first()).toHaveValue('1012')
  await expect.poll(() => widthOf(page)).toBe(1012)
  await expect(page.locator('.look-slider input').first()).toBeFocused()
  await resets.first().click()
  await expect(page.locator('.look-panel input[name=markblink-theme]').first()).toBeChecked()
  // The others stay as they were, and nothing takes the reader's own work away.
  await expect(page.locator('html')).toHaveAttribute('data-font', 'mono')
  await expect(page.locator('.look-css textarea')).toHaveValue('h1 { color: teal }')
  await page.locator('.look-footer button').first().click()
  await page.locator('.look-footer button').first().click()
  await expect(page.locator('html')).toHaveAttribute('data-font', 'mono')

  // The keys still reach the panel after a button in it is gone.
  await expect(page.locator('.look-panel input[name=markblink-theme]').first()).not.toBeFocused()
  await page.locator('.look-panel input[name=markblink-theme]').last().check()
  await resets.first().press('Enter')
  await expect(page.locator('.look-panel input[name=markblink-theme]').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.locator('.look-panel')).toBeHidden()
})

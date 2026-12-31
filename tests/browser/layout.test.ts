import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { BrowserContext, Page } from '@playwright/test'
import { expect, test } from './extension'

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
    .poll(() =>
      context
        .serviceWorkers()[0]!
        .evaluate(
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
  // The sidebar that the reader uses stays open, and the document still remembers its own.
  await page.goto(a)
  await expect.poll(() => widthOf(page)).toBe(1200)
  await expect(sidebar).toBeVisible()
  await page.keyboard.press('Alt+Shift+L')
  await setWidth(page, 1100)
  await saved(context, { textWidth: 1100 })
  const other = await context.newPage()
  await other.goto(a)
  await expect.poll(() => widthOf(other)).toBe(1100)
  await expect(other.locator('.sidebar')).toBeHidden()
  // Closed by the reader, it is closed. A document that has it open opens it again.
  await page.keyboard.press('Alt+Shift+S')
  await expect(sidebar).toBeHidden()
  await page.reload()
  await expect.poll(() => widthOf(page)).toBe(1100)
  await expect(sidebar).toBeHidden()
  await page.goto(b)
  await expect(sidebar).toBeVisible()
  // What is seen is what the others get.
  await page.goto(a)
  await expect(sidebar).toBeVisible()
  await page.keyboard.press('Alt+Shift+L')
  await page.locator('.look-share button').first().click()
  await expect(other.locator('.sidebar')).toBeVisible()
  await expect(sidebar).toBeVisible()
})

test('a button uses the layout for the folder, the tree or all projects', async ({
  page,
  context,
  file,
}) => {
  test.slow()
  const root = await projects(file)
  const at = (name: string) => new URL(name, root).href
  /** Opens a document with a width and a theme of its own. */
  const openOwn = async (name: string) => {
    const other = await context.newPage()
    await other.goto(at(name))
    await expect(other.locator('article')).toBeVisible()
    await other.keyboard.press('Alt+Shift+L')
    await setOwn(other)
    return other
  }
  const setOwn = async (other: Page) => {
    const since = Date.now()
    await setWidth(other, 700)
    await other.locator('.look-panel input[name=markblink-theme]').last().check()
    await expect.poll(() => widthOf(other)).toBe(700)
    // A button pressed elsewhere must come after it.
    await saved(context, { textWidth: 700, theme: 'dark' }, since)
  }
  const others = {
    folder: await openOwn('one/docs/b.md'),
    tree: await openOwn('one/top.md'),
    all: await openOwn('two/c.md'),
  }
  await page.bringToFront()
  await page.goto(at('one/docs/a.md'))
  await expect(page.locator('article')).toBeVisible()
  await page.keyboard.press('Alt+Shift+L')
  const buttons = page.locator('.look-share button')
  await expect(buttons).toHaveCount(3)
  const reach = { folder: ['folder'], tree: ['folder', 'tree'], all: ['folder', 'tree', 'all'] }
  for (const [index, [button, reached]] of Object.entries(reach).entries()) {
    const width = 800 + index * 100
    await setWidth(page, width)
    await buttons.nth(index).click()
    await expect(buttons.nth(index), button).toBeDisabled()
    for (const [name, other] of Object.entries(others)) {
      const isReached = reached.includes(name)
      await expect.poll(() => widthOf(other), `${button}: ${name}`).toBe(isReached ? width : 700)
      const theme = isReached ? 'auto' : 'dark'
      await expect(other.locator('html')).toHaveAttribute('data-theme', theme)
      if (isReached) await setOwn(other)
    }
  }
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

test('the panel and the edge of the sidebar follow each other', async ({ page, file }) => {
  await page.goto(await file('a.md', text))
  const slider = page.locator('.look-slider', { has: page.locator('[max="560"]') })
  await width(page, 300)
  await page.keyboard.press('Alt+Shift+L')
  await slider.locator('input').fill('400')
  await width(page, 400)
  await expect(page.locator('.sidebar-grip')).toHaveAttribute('aria-valuenow', '400')
  await page.locator('.sidebar-grip').press('ArrowRight')
  await width(page, 416)
  await expect(slider.locator('output')).toHaveText('416px')
  await expect(slider.locator('input')).toHaveValue('416')
  // Looking at the width from before does not choose it.
  await page.locator('.look-footer button').first().click()
  await width(page, 300)
  await page.reload()
  await width(page, 416)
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
  await width(page, 316)

  // Whatever is chosen in the tree, also when it has a layout of its own.
  await page.keyboard.press('Alt+Shift+L')
  await setWidth(page, 700)
  await pick('top.md')
  await expect(page).toHaveURL(/top\.md$/)
  await width(page, 316)

  // Up and down, and then into another project.
  await page.locator('.tree-head .text-button').click()
  await width(page, 316)
  await page.locator('.tree summary').filter({ hasText: 'two' }).click()
  await pick('c.md')
  await expect(page).toHaveURL(/two\/c\.md$/)
  await width(page, 316)
  await page.locator('.tree li').filter({ hasText: 'two' }).locator('.tree-top').first().click()
  await width(page, 316)

  // Another tab begins with what its project had, and changes nothing in this one.
  const other = await context.newPage()
  await other.goto(at('one/docs/a.md'))
  await width(other, 316)
  // Nor does an open sidebar stay open in another tree, where a document has it closed.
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
  await width(other, 300)
  await other.locator('.sidebar-grip').press('ArrowLeft')
  await width(other, 284)
  await saved(context, { width: 284 })
  await width(page, 316)
  // Back in the first project, whose tree this tab did not show.
  await other.goto(at('one/top.md'))
  await width(other, 316)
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

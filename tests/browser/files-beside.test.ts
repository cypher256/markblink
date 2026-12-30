import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { expect, hear, openPopup, test } from './extension'

test.use({ viewport: { width: 1300, height: 800 } })

const RED =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg=='

const write = async (root: URL, files: Record<string, string | Uint8Array>) => {
  for (const [name, content] of Object.entries(files)) {
    const path = fileURLToPath(new URL(encodeURI(name), root))
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content)
  }
}
const row = (page: Page, name: string) =>
  page.locator('.tree li > a').filter({ hasText: new RegExp(`^${name.replace('.', '\\.')}$`) })
const pane = (page: Page) => page.locator('.file-pane')
const lines = (page: Page) => pane(page).locator('.line')

/** Opens a document in a project, with the tree and the other files in sight. */
async function open(page: Page, url: string) {
  await write(new URL('.', url), { '.git/HEAD': '' })
  await page.goto(url)
  await page.locator('.sidebar-tabs button').nth(1).click()
  await page.locator('.tree .others > summary').click()
}

test('shows other files beside the tree, and goes back to the document', async ({ page, file }) => {
  const url = await file('a.md', `# A\n\n${'Text.\n\n'.repeat(200)}`)
  const root = new URL('.', url)
  await write(root, {
    'code.ts': '/* one\ntwo */\nconst a = 1\n',
    'data.csv': 'x,y\n1,2\n',
    'page.html': '<link rel="stylesheet" href="page.css"><h1>Page</h1>',
    'page.css': 'h1 { color: rgb(1, 2, 3) }',
    'picture.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"/>',
    'red.png': Buffer.from(RED, 'base64'),
    'zip.bin': new Uint8Array([80, 75, 0, 0]),
  })
  await open(page, url)
  await page.locator('article p').nth(150).scrollIntoViewIfNeeded()
  const place = await page.evaluate(() => scrollY)
  expect(place).toBeGreaterThan(1000)

  await row(page, 'code.ts').click()
  await expect(lines(page)).toHaveText(['/* one', 'two */', 'const a = 1'])
  // A color goes on in the next line.
  await expect(lines(page).nth(1).locator('.hljs-comment')).toHaveText('two */')
  await expect(page.locator('article')).toBeHidden()
  await expect(page).toHaveTitle('code.ts')
  // There is nothing to save, and no other source.
  await expect(page.locator('.toolbar .icon-button:visible')).toHaveCount(2)
  await expect(page.locator('.crumbs li').last()).toHaveText('code.ts')
  await expect(page.locator('.tree [aria-current]')).toHaveText('code.ts')
  expect(await page.evaluate(() => scrollY)).toBe(0)

  await row(page, 'data.csv').click()
  await expect(lines(page)).toHaveText(['x,y', '1,2'])

  await row(page, 'red.png').click()
  const image = pane(page).locator('img')
  await expect.poll(() => image.evaluate((x) => (x as HTMLImageElement).naturalWidth)).toBe(1)
  await row(page, 'picture.svg').click()
  await pane(page).locator('.image-button').click()
  await expect(page.locator('dialog.zoom')).toBeVisible()
  await page.keyboard.press('Escape')

  await row(page, 'page.html').click()
  const inside = pane(page).frameLocator('iframe').locator('h1')
  await expect(inside).toHaveCSS('color', 'rgb(1, 2, 3)')
  // Only the page in the frame scrolls.
  expect(
    await page.evaluate(() => {
      const { scrollWidth, scrollHeight, clientWidth, clientHeight } = document.documentElement
      return scrollWidth === clientWidth && scrollHeight === clientHeight
    }),
  ).toBe(true)
  // Its text is one press away, as for a document.
  await page.keyboard.press('Alt+Shift+U')
  await expect(lines(page)).toContainText(['<h1>Page</h1>'])
  await page.keyboard.press('Alt+Shift+U')
  await expect(inside).toBeVisible()

  await row(page, 'zip.bin').click()
  await expect(pane(page).locator('.file-refused')).toBeVisible()

  await page.goBack()
  await expect(inside).toBeVisible()
  await page.reload()
  await expect(inside).toBeVisible()
  await expect(page.locator('article')).toBeHidden()

  await row(page, 'a.md').click()
  await expect(page.locator('article')).toBeVisible()
  await expect(pane(page)).toBeHidden()
  await expect(page).toHaveTitle('A')
  await expect(page.locator('.tree [aria-current]')).toHaveText('a.md')
})

test('returns to the place in the document', async ({ page, file }) => {
  const url = await file('a.md', `# A\n\n${'Text.\n\n'.repeat(200)}## End\n`)
  await write(new URL('.', url), { 'b.txt': 'b\n' })
  await open(page, url)
  const place = () => page.evaluate(() => Math.round(scrollY))
  await page.evaluate(() => scrollTo({ top: 3000, behavior: 'instant' }))
  await expect.poll(() => page.evaluate(() => history.state?.markblinkPlace)).toBeTruthy()
  await row(page, 'b.txt').click()
  await expect(lines(page)).toHaveText(['b'])
  await page.goBack()
  await expect(page.locator('article')).toBeVisible()
  await expect.poll(async () => Math.abs((await place()) - 3000)).toBeLessThan(5)

  await row(page, 'b.txt').click()
  await expect(lines(page)).toHaveText(['b'])
  await row(page, 'a.md').click()
  await expect.poll(async () => Math.abs((await place()) - 3000)).toBeLessThan(5)

  // The contents lead to the document, too.
  await row(page, 'b.txt').click()
  await expect(lines(page)).toHaveText(['b'])
  await page.locator('.sidebar-tabs button').first().click()
  await page.locator('.outline a', { hasText: 'End' }).click()
  await expect(page.locator('article h2')).toBeInViewport()
  await page.reload()
  await expect(page.locator('article h2')).toBeInViewport()
})

test('shows the file that was pressed last', async ({ page, file }) => {
  const url = await file('a.md', '# A\n')
  await write(new URL('.', url), {
    'large.txt': 'large\n'.repeat(500_000),
    'small.txt': 'small\n',
  })
  await open(page, url)
  await row(page, 'small.txt').waitFor()
  await page.evaluate(() => {
    const links = [...document.querySelectorAll<HTMLElement>('.tree .others li > a')]
    for (const link of links) link.click()
  })
  await expect(lines(page)).toHaveText(['small'])
  await page.waitForTimeout(1500)
  await expect(lines(page)).toHaveText(['small'])
})

test('keeps a web page in its frame', async ({ page, file }) => {
  const url = await file('a.md', '# A\n')
  await write(new URL('.', url), {
    'page.html': `<h1></h1><script>
      const attempt = (run) => { try { run(); return 'done' } catch { return 'refused' } }
      const results = [
        attempt(() => parent.document.body.innerHTML),
        attempt(() => parent.sessionStorage.length),
        attempt(() => (top.location.href = 'about:blank')),
      ]
      document.querySelector('h1').textContent = results.join()
    </script>`,
  })
  await open(page, url)
  await row(page, 'page.html').click()
  const inside = pane(page).frameLocator('iframe').locator('h1')
  await expect(inside).toHaveText(/^refused,refused,/)
  await page.waitForTimeout(500)
  expect(page.url()).toBe(url)
  await expect(inside).toBeVisible()
})

test('follows a file that is shown', async ({ page, file }) => {
  const url = await file('a.md', '# A\n')
  const root = new URL('.', url)
  const svg = (width: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="200"/>`
  await write(root, { 'b.json': '{"a": 1}\n', 'c.svg': svg(200) })
  await open(page, url)
  await row(page, 'b.json').click()
  await expect(lines(page)).toHaveText(['{"a": 1}'])
  await write(root, { 'b.json': '{"a": 2}\n' })
  await expect(lines(page)).toHaveText(['{"a": 2}'])
  await expect(lines(page).locator('.hljs-number')).toHaveText('2')

  await row(page, 'c.svg').click()
  const width = () =>
    pane(page)
      .locator('img')
      .evaluate((x) => (x as HTMLImageElement).naturalWidth)
  await expect.poll(width).toBe(200)
  await write(root, { 'c.svg': svg(320) })
  await expect.poll(width).toBe(320)
})

test('keeps the place in a web page that follows its file', async ({ page, file }) => {
  const url = await file('a.md', '# A\n')
  const root = new URL('.', url)
  const html = (title: string) =>
    `<!doctype html><h1>${title}</h1><a href="next.html">Next</a><div style="height: 5000px"></div>`
  await write(root, { 'a page.html': html('one'), 'next.html': html('next') })
  await open(page, url)
  await row(page, 'a page.html').click()
  const inside = pane(page).frameLocator('iframe')
  const title = inside.locator('h1')
  await expect(title).toHaveText('one')
  await title.evaluate(() => scrollTo(0, 1500))
  await write(root, { 'a page.html': html('two') })
  await expect(title).toHaveText('two')
  await expect.poll(() => title.evaluate(() => scrollY)).toBe(1500)

  // Another page that the reader went on to is left alone.
  await inside.locator('a').click()
  await expect(title).toHaveText('next')
  await title.evaluate((x) => (x.textContent = 'reading'))
  await write(root, { 'a page.html': html('three') })
  await page.waitForTimeout(2000)
  await expect(title).toHaveText('reading')
})

test('follows a web page that asks before it is left', async ({ page, file }) => {
  const url = await file('a.md', '# A\n')
  const root = new URL('.', url)
  const html = (title: string) =>
    `<!doctype html><h1>${title}</h1><script>onbeforeunload = () => 'Leave?'</script>`
  await write(root, { 'page.html': html('one') })
  await open(page, url)
  await row(page, 'page.html').click()
  const title = pane(page).frameLocator('iframe').locator('h1')
  // Chrome lets a page ask only after it was clicked.
  await title.click()
  let asked = 0
  page.on('dialog', (dialog) => {
    asked++
    void dialog.dismiss()
  })
  await write(root, { 'page.html': html('two') })
  await expect(title).toHaveText('two')
  expect(asked).toBe(0)
})

test('shows the newest text when looks at the file overlap', async ({ page, file }) => {
  const url = await file('a.md', '# A\n')
  const root = new URL('.', url)
  const text = (last: string) => `${'line\n'.repeat(300_000)}${last}\n`
  await write(root, { 'b.txt': text('one') })
  await open(page, url)
  await row(page, 'b.txt').click()
  await page.evaluate(() => {
    // As when the reader leaves the tab and comes back, again and again.
    for (let i = 0; i < 20; i++)
      setTimeout(() => document.dispatchEvent(new Event('visibilitychange')), i * 25)
  })
  await expect(pane(page).locator('.source')).toContainText('one')
  await write(root, { 'b.txt': text('two') })
  await page.evaluate(() => {
    for (let i = 0; i < 20; i++)
      setTimeout(() => document.dispatchEvent(new Event('visibilitychange')), i * 100)
  })
  await expect(pane(page).locator('.source')).toContainText('two')
})

test('lists the document under its own name while another file is shown', async ({
  page,
  context,
  settings,
  file,
}) => {
  const url = await file('a.md', '# First\n')
  await write(new URL('.', url), { 'code.ts': 'const a = 1\n' })
  await open(page, url)
  await row(page, 'code.ts').click()
  await expect(page).toHaveTitle('code.ts')
  const names = page.locator('.recent li strong')

  // Turned on in the popup, in the sidebar, and when the page loads.
  const popup = await openPopup(context, page, settings.id)
  await expect.poll(popup.text).toBeTruthy()
  await popup.turnRecentOn()
  await expect.poll(popup.text).toContain('First')

  await page.bringToFront()
  await page.locator('.sidebar-tabs button').last().click()
  await expect(names).toHaveText(['First'])
  await page.locator('.recent').getByRole('checkbox').uncheck()
  await page.locator('.recent li').getByRole('button').last().click()
  await expect(names).toHaveCount(0)
  await page.locator('.recent').getByRole('checkbox').check()
  await expect(names).toHaveText(['First'])

  const told = await hear(context, 'opened')
  await page.reload()
  await told()
  await expect(page).toHaveTitle('code.ts')
  await page.locator('.sidebar-tabs button').first().click()
  await page.locator('.sidebar-tabs button').last().click()
  await expect(names).toHaveText(['First'])
})

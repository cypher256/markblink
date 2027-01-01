import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { background, expect, hear, openPopup, readDownloads, test } from './extension'

const RED =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='

test('lists folders and Markdown first', async ({ page, file }) => {
  const url = await file('10.md', '# Ten\n')
  await file('2.md', '# Two\n')
  await file('data.json', '{}')
  const folder = new URL('.', url)
  await mkdir(fileURLToPath(new URL('notes', folder)))
  await page.goto(folder.href)
  await expect(page.locator('.files').first().getByRole('link')).toHaveText([
    'notes/',
    '2.md',
    '10.md',
  ])
  await expect(page.getByRole('link', { name: 'data.json' })).toBeHidden()
  await page.locator('summary').click()
  await expect(page.getByRole('link', { name: 'data.json' })).toBeVisible()
  await page.getByRole('link', { name: '2.md' }).click()
  await expect(page.locator('h1')).toHaveText('Two')
})

test('remembers opened files only while told to', async ({ page, context, settings, file }) => {
  const list = await context.newPage()
  await list.goto(`chrome-extension://${settings.id}/popup.html`)
  await expect(list.getByRole('checkbox')).not.toBeChecked()
  const told = await hear(context, 'opened')
  await page.goto(await file('0.md', '# Before\n'))
  await told()
  await list.getByRole('checkbox').check()

  await page.goto(await file('a.md', '# First\n'))
  await expect(page.locator('h1')).toBeVisible()
  await page.goto(await file('b.md', '# Second\n'))
  await expect(page.locator('h1')).toHaveText('Second')

  await list.reload()
  const names = list.locator('.recent li strong')
  await expect(names).toHaveText(['Second', 'First'])
  await list.locator('.recent li').last().getByRole('button').first().click()
  await expect(names).toHaveText(['First', 'Second'])
  await list.locator('.recent li').last().getByRole('button').last().click()
  await expect(names).toHaveText(['First'])

  await list.getByRole('checkbox').uncheck()
  const toldAgain = await hear(context, 'opened')
  await page.goto(await file('c.md', '# Third\n'))
  await toldAgain()
  await list.reload()
  await expect(names).toHaveText(['First'])
})

test('lists the open file when the list is turned on in the popup', async ({
  page,
  context,
  settings,
  file,
}) => {
  await page.goto(await file('a.md', '# First\n'))
  await expect(page.locator('h1')).toHaveText('First')
  const popup = await openPopup(context, page, settings.id)
  await expect.poll(popup.text).toBeTruthy()
  await popup.turnRecentOn()
  await expect.poll(popup.text).toContain('First')
})

test('lists the open file as soon as the reader turns the list on', async ({ page, file }) => {
  await page.goto(await file('a.md', '# First\n'))
  await page.locator('.sidebar-tabs button').last().click()
  await page.locator('.recent').getByRole('checkbox').check()
  await expect(page.locator('.recent li strong')).toHaveText(['First'])
})

test('saves one file that works alone', async ({ page, context, file }) => {
  await file('red.png', Buffer.from(RED, 'base64'))
  await page.goto(
    await file(
      'a.md',
      '# A: "test"\n\n![red](red.png) ![gone](gone.png)\n\n$x^2$\n\n```mermaid\ngraph LR\nA-->B\n```\n\n```dot\ndigraph { a -> b }\n```\n\n[next](b.md)\n',
    ),
  )
  await expect(page.locator('.katex')).toBeVisible()
  await expect(page.locator('.diagram')).toHaveCount(2)
  const saving = page.waitForEvent('download')
  await page.keyboard.press('Alt+Shift+H')
  const download = await saving
  expect(download.suggestedFilename()).toBe('A test.html')
  const html = await readFile((await download.path())!, 'utf8')
  expect(html).not.toMatch(/chrome-extension:|file:\/\/|<script|class="[^"]*\bui\b/)

  const path = test.info().outputPath('saved.html')
  await writeFile(path, html)
  const saved = await context.newPage()
  await saved.goto(`file://${path}`)
  await expect(saved.locator('h1')).toHaveText('A: "test"')
  expect(await saved.evaluate(() => document.images[0]!.naturalWidth)).toBe(1)
  await expect(saved.locator('.diagram svg').first()).toBeVisible()
  await expect(saved.locator('.diagram').nth(1).locator('svg').first()).toBeVisible()
  const fonts = () => document.fonts.ready.then(() => document.fonts.check('16px KaTeX_Math'))
  expect(await saved.evaluate(fonts)).toBe(true)
})

test('saves all of a long document as soon as its beginning is there', async ({ page, file }) => {
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('article h1')) return
      observer.disconnect()
      const keys = { code: 'KeyH', key: 'H', altKey: true, shiftKey: true, bubbles: true }
      document.documentElement.dispatchEvent(new KeyboardEvent('keydown', keys))
    })
    observer.observe(document, { childList: true, subtree: true })
  })
  const saving = page.waitForEvent('download')
  await page.goto(await file('long.md', `# Long\n\n${'Some text.\n\n'.repeat(20_000)}The end.\n`))
  const html = await readFile((await (await saving).path())!, 'utf8')
  expect(html.match(/Some text\./g)).toHaveLength(20_000)
  expect(html).toContain('The end.')
})

test('saves and copies on a page in a sandbox', async ({
  page,
  context,
  settings,
  site,
  downloads,
}) => {
  const origin = await site({
    '/a.md': {
      type: 'text/plain',
      body: '# Raw\n\n```js\nconst a = 1\n```\n\n$x$\n',
      headers: {
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    },
  })
  await page.goto(`${origin}/a.md`)
  const popup = await openPopup(context, page, settings.id)
  await expect.poll(popup.buttonCount).toBeGreaterThan(1)
  await popup.clickButton(0)
  await expect(page.locator('.hljs-keyword')).toBeVisible()
  await expect(page.locator('.katex')).toBeVisible()
  await page.locator('.copy-button').click()
  await expect(page.locator('.copy-button')).toHaveAttribute('data-done')

  // Twice in a row, and neither may take the place of the other.
  const worker = await background(context)
  const countTabs = () => worker.evaluate(async () => (await chrome.tabs.query({})).length)
  const before = await countTabs()
  await page.keyboard.press('Alt+Shift+H')
  await page.keyboard.press('Alt+Shift+H')
  // Look at the files themselves: Playwright does not tell of every one that a new tab saves.
  const finished = async () =>
    (await readDownloads(downloads)).filter((html) =>
      /<title>Raw<\/title>.*<\/html>\s*$/s.test(html),
    )
  await expect.poll(async () => (await finished()).length).toBe(2)
  await expect.poll(countTabs).toBe(before)
  // Nothing of the files stays behind.
  const kept = await worker.evaluate(async () =>
    Object.keys(await chrome.storage.session.get(null)),
  )
  expect(kept).toEqual([])
})

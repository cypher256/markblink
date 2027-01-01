import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import type { Page } from '@playwright/test'
import { background, hear, expect, test as base } from './extension'

/** Two projects next to each other. Each has a folder that its document is not in. */
const FILES = [
  'book/.git/HEAD',
  'book/en/x.md',
  'book/ja/y.md',
  'book/ja/z.md',
  'book/note.md',
  'other/.git/HEAD',
  'other/deep/w.md',
  'other/v.md',
]

const test = base.extend<{ at: (path: string) => string }>({
  at: async ({ file }, use) => {
    const root = fileURLToPath(new URL('.', await file('top.md', '# Top\n')))
    for (const name of FILES) {
      await mkdir(dirname(root + name), { recursive: true })
      await writeFile(root + name, `# ${name}\n`)
    }
    await use((path) => pathToFileURL(root + path).href)
  },
})
test.use({ viewport: { width: 1300, height: 800 } })

const showTree = (page: Page) => page.locator('.sidebar-tabs button').nth(1).click()
const documents = (page: Page) => page.locator('.tree li > a')
const top = (page: Page) => page.locator('.tree-head a')
const filter = (page: Page) => page.locator('.tree').getByRole('searchbox')
const folder = (page: Page, name: string) =>
  page.locator('.tree summary').filter({ hasText: new RegExp(`^${name}$`) })
const makeTop = async (page: Page, name: string) => {
  await folder(page, name).hover()
  await page.locator(`.tree-top[aria-label$=": ${name}"]`).click()
}

test('two tabs do not share folders, top or filter', async ({ page, context, at }) => {
  await page.goto(at('book/ja/y.md'))
  await showTree(page)
  await expect(documents(page)).toHaveText(['y.md', 'z.md', 'note.md'])
  const other = await context.newPage()
  await other.goto(at('book/ja/z.md'))
  await showTree(other)
  await expect(documents(other)).toHaveCount(3)

  await folder(page, 'en').click()
  await expect(documents(page)).toHaveCount(4)
  await filter(other).fill('note')
  await expect(documents(other)).toHaveText(['note.md'])
  await other.locator('.tree-head .text-button').click()
  await expect(top(other)).not.toHaveText('book')
  await page.reload()
  await other.reload()
  await expect(top(page)).toHaveText('book')
  await expect(top(other)).not.toHaveText('book')
  await expect(documents(page)).toHaveText(['x.md', 'y.md', 'z.md', 'note.md'])
  await expect(filter(page)).toHaveValue('')
  await expect(documents(other)).toHaveText(['note.md'])
})

test('open and closed folders stay so in every way to another document', async ({ page, at }) => {
  await page.goto(at('book/note.md'))
  await showTree(page)
  await expect(documents(page)).toHaveText(['note.md'])
  await folder(page, 'en').click()
  await folder(page, 'ja').click()
  const all = ['x.md', 'y.md', 'z.md', 'note.md']
  await expect(documents(page)).toHaveText(all)

  await documents(page).filter({ hasText: 'x.md' }).click()
  await expect(page.locator('h1')).toHaveText('book/en/x.md')
  await expect(documents(page)).toHaveText(all)
  await page.goBack()
  await expect(page.locator('h1')).toHaveText('book/note.md')
  await expect(documents(page)).toHaveText(all)
  await page.goForward()
  await expect(page.locator('h1')).toHaveText('book/en/x.md')
  await expect(documents(page)).toHaveText(all)

  await folder(page, 'ja').click()
  // Chrome tells about it a moment later than it can be seen, and no reader leaves so soon.
  const kept = () => page.evaluate(() => sessionStorage.getItem('markblink-tree'))
  await expect.poll(kept).not.toMatch(/"open":\[[^\]]*\/ja\//)
  await page.goto(at('book/note.md'))
  await expect(page.locator('h1')).toHaveText('book/note.md')
  await expect(folder(page, 'en').locator('..')).toHaveAttribute('open')
  await expect(folder(page, 'ja').locator('..')).not.toHaveAttribute('open')
  await page.reload()
  await expect(folder(page, 'en').locator('..')).toHaveAttribute('open')
  await expect(folder(page, 'ja').locator('..')).not.toHaveAttribute('open')
})

test('the way to the document is open, even through a folder that was closed', async ({
  page,
  context,
  at,
}) => {
  await page.goto(at('book/ja/y.md'))
  await showTree(page)
  await expect(documents(page)).toHaveCount(3)
  await folder(page, 'ja').click()
  // It stays closed on this page, also when the tree looks at the files again.
  const looked = await hear(context, 'changed')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await looked()
  await expect(folder(page, 'ja').locator('..')).not.toHaveAttribute('open')
  await page.goto(at('book/ja/z.md'))
  await expect(page.locator('.tree [aria-current]')).toHaveText('z.md')
  await expect(page.locator('.tree [aria-current]')).toBeVisible()
})

test('stays as it is while the folders cannot be read', async ({ page, context, at }) => {
  await page.goto(at('book/ja/y.md'))
  await showTree(page)
  await expect(documents(page)).toHaveText(['y.md', 'z.md', 'note.md'])
  const comeBack = async () => {
    const looked = await hear(context, 'changed')
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await looked()
  }
  const worker = await background(context)
  await worker.evaluate(() => {
    const read = fetch
    const refuse = async (...input: Parameters<typeof fetch>) => {
      if (String(input[0]).endsWith('/')) throw new Error('Too busy')
      return read(...input)
    }
    Object.assign(globalThis, { fetch: refuse, answerAgain: () => (globalThis.fetch = read) })
  })
  await writeFile(fileURLToPath(at('book/new.md')), '# New\n')
  await comeBack()
  await expect(documents(page)).toHaveText(['y.md', 'z.md', 'note.md'])
  // Also when the next page begins like that.
  await page.goto(at('book/ja/z.md'))
  await expect(page.locator('.tree [aria-current]')).toHaveText('z.md')
  await comeBack()
  await expect(documents(page)).toHaveText(['y.md', 'z.md', 'note.md'])

  await worker.evaluate(() => void (globalThis as any).answerAgain())
  await comeBack()
  await expect(documents(page)).toHaveText(['y.md', 'z.md', 'new.md', 'note.md'])
  // A folder that answers and has nothing in it any more is another matter.
  await folder(page, 'en').click()
  await expect(documents(page)).toHaveCount(5)
  await rm(fileURLToPath(at('book/en/x.md')))
  await comeBack()
  await expect(documents(page)).toHaveText(['y.md', 'z.md', 'new.md', 'note.md'])
})

test('looks again soon when the first folder does not answer', async ({ page, context, at }) => {
  await page.goto(at('book/ja/y.md'))
  await expect(page.locator('.sidebar')).toBeVisible()
  const worker = await background(context)
  await worker.evaluate(() => {
    const read = fetch
    const stall = async (...input: Parameters<typeof fetch>) =>
      String(input[0]).endsWith('/') ? new Response(new ReadableStream()) : read(...input)
    Object.assign(globalThis, { fetch: stall, answerAgain: () => (globalThis.fetch = read) })
  })
  await showTree(page)
  await expect(page.locator('.tree p').last()).toHaveText(/permission|権限がありません/)
  await worker.evaluate(() => void (globalThis as any).answerAgain())
  await expect(page.locator('.tree [aria-current]')).toHaveText('y.md')
})

test('a higher top stays for the documents below it', async ({ page, at }) => {
  await page.goto(at('book/ja/y.md'))
  await showTree(page)
  await expect(top(page)).toHaveText('book')
  const above = await top(page).evaluate(
    (link: HTMLAnchorElement) => new URL('../', link.href).href,
  )
  await page.locator('.tree-head .text-button').click()
  await expect(top(page)).toHaveAttribute('href', above)
  await folder(page, 'other').click()
  await expect(documents(page).filter({ hasText: 'v.md' })).toBeVisible()

  await page.goto(at('other/deep/w.md'))
  await expect(top(page)).toHaveAttribute('href', above)
  await expect(page.locator('.tree [aria-current]')).toHaveText('w.md')
  await expect(documents(page).filter({ hasText: 'y.md' })).toBeVisible()
})

test('a top without the document lasts until the next page', async ({ page, at }) => {
  await page.goto(at('book/ja/y.md'))
  await showTree(page)
  await expect(documents(page)).toHaveCount(3)
  await makeTop(page, 'en')
  await expect(top(page)).toHaveText('en')
  await expect(documents(page)).toHaveText(['x.md'])
  await page.reload()
  await expect(top(page)).toHaveText('book')
  await expect(page.locator('.tree [aria-current]')).toHaveText('y.md')

  await makeTop(page, 'en')
  await expect(top(page)).toHaveText('en')
  await page.goto(at('other/v.md'))
  await expect(top(page)).toHaveText('other')
})

test('the filter goes on below another top, and ends in another project', async ({ page, at }) => {
  await page.goto(at('book/ja/y.md'))
  await showTree(page)
  await expect(documents(page)).toHaveCount(3)
  await filter(page).fill('.md')
  await expect(documents(page)).toHaveText(['x.md', 'y.md', 'z.md', 'note.md'])
  await makeTop(page, 'ja')
  await expect(top(page)).toHaveText('ja')
  await expect(filter(page)).toHaveValue('.md')
  await expect(documents(page)).toHaveText(['y.md', 'z.md'])

  // This name fits the filter, too, but it is not below the top.
  await page.goto(at('other/v.md'))
  await expect(filter(page)).toHaveValue('')
  await expect(top(page)).toHaveText('other')
  await expect(documents(page)).toHaveText(['v.md'])
})

test('folders with unusual names are remembered, too', async ({ page, at }) => {
  const windows = process.platform === 'win32'
  const names = [
    'a b',
    '100% #1',
    "it's (new) [x]",
    'A&B;c=d,e+f@g!$~',
    '日本語 が',
    '%20',
    '{x}^`',
  ]
  if (!windows) names.push('q?*"<|>', 'back\\slash')
  const base = fileURLToPath(at('book/'))
  for (const name of names) {
    await mkdir(`${base}names/${name}`, { recursive: true })
    await writeFile(`${base}names/${name}/in ${name}.md`, '# In\n')
  }
  await writeFile(`${base}names/first.md`, '# First\n')
  await page.goto(at('book/names/first.md'))
  await showTree(page)
  const inside = page.locator('.tree details details > summary')
  await expect(inside).toHaveCount(names.length)
  for (let i = 0; i < names.length; i++) await inside.nth(i).click()
  await expect(documents(page)).toHaveCount(names.length + 2)

  await page.goto(at('book/note.md'))
  await expect(documents(page)).toHaveCount(names.length + 2)
  // Each one can be opened, is marked in the tree, and leaves the others open.
  for (const name of names) {
    const link = documents(page).filter({ hasText: `in ${name}.md` })
    await link.click()
    await expect(page.locator('h1')).toHaveText('In')
    await expect(page.locator('.tree [aria-current]')).toHaveText(`in ${name}.md`)
    await expect(documents(page)).toHaveCount(names.length + 2)
  }
})

test('a folder that is pressed right before leaving is remembered', async ({ page, at }) => {
  await page.goto(at('book/note.md'))
  await showTree(page)
  await folder(page, 'en').click()
  await folder(page, 'ja').click()
  await expect(documents(page)).toHaveCount(4)
  await page.evaluate(() => {
    const folders = [...document.querySelectorAll<HTMLElement>('.tree summary')]
    folders.find(({ textContent }) => textContent === 'ja')!.click()
    // Chrome tells about the press later than this.
    dispatchEvent(new Event('pagehide'))
    const { open } = JSON.parse(sessionStorage.getItem('markblink-tree')!)
    ;(globalThis as any).open = open.map((address: string) => address.split('/').at(-2))
  })
  expect(await page.evaluate(() => (globalThis as any).open)).toEqual(['en'])
})

test('what the tab remembers is there again when Chrome has lost it', async ({ page, at }) => {
  await page.goto(at('book/note.md'))
  await showTree(page)
  await folder(page, 'en').click()
  await expect(documents(page)).toHaveText(['x.md', 'note.md'])
  await page.locator('.sidebar-grip').press('ArrowRight')
  await expect(page.locator('.sidebar')).toHaveCSS('width', '336px')
  // Chrome does this on its own for about one page in a hundred.
  await page.addInitScript(() => sessionStorage.clear())
  await page.goto(at('book/ja/y.md'))
  await expect(page.locator('h1')).toHaveText('book/ja/y.md')
  await expect(documents(page)).toHaveText(['x.md', 'y.md', 'z.md', 'note.md'])
  await expect(page.locator('.sidebar')).toHaveCSS('width', '336px')

  // Also the way to what was found, which counts once.
  await filter(page).fill('book/en')
  await page.locator('.tree .hits a').first().click()
  await expect(page).toHaveURL(/x\.md$/)
  await expect(filter(page)).toHaveValue('book/en')
  const here = () => page.evaluate(() => (CSS as any).highlights.get('markblink-here')?.size ?? 0)
  await expect.poll(here).toBe(1)
  await page.goto(at('book/note.md'))
  await expect(page.locator('h1')).toHaveText('book/note.md')
  await page.goto(at('book/en/x.md'))
  await expect(page.locator('h1')).toHaveText('book/en/x.md')
  expect(await here()).toBe(0)
})

test('asks for what the tab remembers only when another document was open in it', async ({
  page,
  context,
  file,
}) => {
  const worker = await background(context)
  await worker.evaluate(() => {
    const asked: string[] = []
    Object.assign(globalThis, { asked })
    chrome.runtime.onMessage.addListener(({ request }) => void asked.push(request))
  })
  const asked = () => worker.evaluate(() => (globalThis as unknown as { asked: string[] }).asked)
  await page.goto(await file('a.md', '# A\n'))
  // It comes after all that the page waits for.
  await expect.poll(asked).toContain('opened')
  expect(await asked()).not.toContain('recall')

  // As Chrome does it now and then.
  await page.addInitScript(() => sessionStorage.clear())
  const count = async () => (await asked()).filter((request) => request === 'recall').length
  await page.reload()
  await expect.poll(count).toBe(1)
  await page.goto(await file('b.md', '# B\n'))
  await expect.poll(count).toBe(2)
})

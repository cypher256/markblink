import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { background, expect, test } from './extension'

test.use({ viewport: { width: 1300, height: 800 } })

const filler = 'Text.\n\n'.repeat(200)
const write = async (root: URL, files: Record<string, string>) => {
  for (const [name, content] of Object.entries(files)) {
    const path = fileURLToPath(new URL(encodeURI(name), root))
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content)
  }
}
const tree = (page: Page) => page.locator('.tree')
const names = (page: Page) => tree(page).locator('li > a')
const hits = (page: Page) => tree(page).locator('.hits a')
const field = (page: Page) => tree(page).getByRole('searchbox')
/** Opens a document, and the search as soon as it is there. */
const search = async (page: Page, url: string) => {
  await page.goto(url)
  await expect(page.locator('article > .part').first()).toBeVisible()
  await page.keyboard.press('ControlOrMeta+Shift+F')
}
/** What is colored as the place that the reader came for. */
const here = (page: Page) =>
  page.evaluate(() => {
    const [range] = [...(CSS as any).highlights.get('markblink-here')] as Range[]
    if (!range) return null
    const { top } = range.getBoundingClientRect()
    return { text: range.toString(), isOnScreen: top > 0 && top < innerHeight }
  })

test('searches the text of all documents, and opens the place', async ({ page, file }) => {
  const root = new URL('.', await file('README.md', '# Read me\n\nNothing here.\n'))
  await write(root, {
    '.git/HEAD': '',
    'docs/guide.md': `# Guide\n\n${filler}The **Needle** is [here](x.md).\n\n${filler}`,
    'docs/deep/code.md': `# Code\n\n${filler}\`\`\`js\nconst needle = 1\n\`\`\`\n\n${filler}`,
    'needle.md': '# Only the name\n',
    'node_modules/x/a.md': 'needle\n',
    'notes.txt': 'needle\n',
  })
  await page.bringToFront()
  await search(page, new URL('README.md', root).href)
  await expect(field(page)).toBeFocused()
  await page.keyboard.type('needle')
  await expect(names(page)).toHaveText(['code.md', 'guide.md', 'needle.md'])
  await expect(tree(page).locator('summary')).toHaveText(['docs', 'deep'])
  await expect(hits(page)).toHaveText(['const needle = 1', 'The Needle is here.'])
  await expect(hits(page).locator('mark')).toHaveText(['needle', 'Needle'])

  await hits(page).nth(1).click()
  await expect(page.locator('h1')).toContainText('Guide')
  await expect.poll(() => here(page)).toEqual({ text: 'Needle', isOnScreen: true })
  // The search goes on.
  await expect(field(page)).toHaveValue('needle')
  await expect(names(page)).toHaveCount(3)

  // Colors for code come later, and must not take this one away.
  await hits(page).first().click()
  await expect(page.locator('h1')).toContainText('Code')
  await expect(page.locator('.hljs-keyword')).toBeVisible()
  await expect.poll(() => here(page)).toEqual({ text: 'needle', isOnScreen: true })

  await field(page).fill('')
  await expect.poll(() => here(page)).toBeNull()
  await expect(names(page).first()).toHaveText('code.md')
})

test('tells capital letters from small ones after a press in the field', async ({ page, file }) => {
  const root = new URL('.', await file('README.md', '# Read me\n'))
  await write(root, {
    '.git/HEAD': '',
    'a.md': `# A\n\napi first\n\n${filler}The API and the api.\n`,
    'api.md': '# Name\n',
    'b.md': 'Api\n',
  })
  await search(page, new URL('README.md', root).href)
  await page.keyboard.type('API')
  await expect(names(page)).toHaveText(['a.md', 'api.md', 'b.md'])
  const exact = tree(page).locator('.match-case')
  await expect(exact).toHaveAttribute('aria-pressed', 'false')
  await exact.click()
  await expect(exact).toHaveAttribute('aria-pressed', 'true')
  await expect(names(page)).toHaveText(['a.md'])
  await expect(hits(page)).toHaveText(['The API and the api.'])
  await expect(hits(page).locator('mark')).toHaveText(['API'])
  // The reader can go on writing.
  await expect(field(page)).toBeFocused()

  await hits(page).click()
  await expect(page.locator('h1')).toHaveText('A')
  await expect.poll(() => here(page)).toEqual({ text: 'API', isOnScreen: true })
  const colored = () => page.evaluate(() => (CSS as any).highlights.get('markblink-found').size)
  expect(await colored()).toBe(1)
  await expect(exact).toHaveAttribute('aria-pressed', 'true')
  await expect(names(page)).toHaveText(['a.md'])

  // With the keyboard, and back.
  await field(page).press('Tab')
  await expect(exact).toBeFocused()
  await page.keyboard.press('Space')
  await expect(names(page)).toHaveText(['a.md', 'api.md', 'b.md'])
})

test('goes to a place in the document that is open', async ({ page, file }) => {
  const url = await file(
    'a.md',
    `---\nkey: hidden\n---\n\n# A\n\n${filler}first\n\n${filler}last\n`,
  )
  await write(new URL('.', url), { '.git/HEAD': '' })
  await search(page, url)
  await field(page).fill('last')
  await page.evaluate(() => ((globalThis as any).same = true))
  await hits(page).click()
  await expect.poll(() => here(page)).toEqual({ text: 'last', isOnScreen: true })

  // Also from the source, and into what is folded.
  await page.keyboard.press('Alt+Shift+U')
  await field(page).fill('hidden')
  await hits(page).click()
  await expect.poll(() => here(page)).toEqual({ text: 'hidden', isOnScreen: true })
  await expect(page.locator('article')).toBeVisible()
  expect(await page.evaluate(() => (globalThis as any).same)).toBe(true)
})

test('puts folders with nothing else in them on one row', async ({ page, file }) => {
  const url = await file('a.md', '# A\n')
  await write(new URL('.', url), {
    '.git/HEAD': '',
    'x/y z/1/a.md': 'word\n',
    'x/y z/2/b.md': 'word\n',
    'w/c.md': 'word\n',
  })
  await search(page, url)
  await field(page).fill('word')
  await expect(tree(page).locator('summary')).toHaveText(['w', 'x/y z', '1', '2'])
  await expect(names(page)).toHaveText(['c.md', 'a.md', 'b.md'])
})

test('searches for what is selected', async ({ page, file }) => {
  const url = await file('a.md', '# A\n\nselected\n')
  await write(new URL('.', url), { '.git/HEAD': '', 'b.md': 'also selected\n' })
  await page.goto(url)
  await page.locator('article p').dblclick()
  await page.keyboard.press('ControlOrMeta+Shift+F')
  await expect(field(page)).toHaveValue('selected')
  await expect(hits(page)).toHaveText(['selected', 'also selected'])
})

test('finds what has changed since the last search', async ({ page, file }) => {
  test.slow()
  const url = await file('a.md', '# A\n')
  const root = new URL('.', url)
  await write(root, { '.git/HEAD': '', 'b.md': 'old word\n', 'c.md': 'old word\n' })
  await search(page, url)
  await field(page).fill('word')
  await expect(names(page)).toHaveText(['b.md', 'c.md'])

  await write(root, { 'b.md': 'new\n', 'd.md': 'new word\n' })
  // Windows refuses it while the file is read.
  await expect(() => rm(fileURLToPath(new URL('c.md', root)), { force: true })).toPass()
  // Without touching anything. The busier the computer, the longer it rests between two looks.
  await expect(names(page)).toHaveText(['d.md'], { timeout: 200_000 })
  await write(root, { 'f.md': 'word\n' })
  await page.locator('h1').click()
  await field(page).focus()
  await expect(names(page)).toHaveText(['d.md', 'f.md'])
})

test('shows a part when a word is everywhere', async ({ page, file }) => {
  const url = await file('a.md', '# A\n')
  const files = Array.from({ length: 320 }, (_, i) => [`${i}.md`, 'word\n'.repeat(9)])
  await write(new URL('.', url), { '.git/HEAD': '', ...Object.fromEntries(files) })
  await search(page, url)
  await field(page).fill('word')
  await expect(tree(page).getByRole('status')).toContainText('320')
  await expect(names(page)).toHaveCount(300)
  await expect(tree(page).locator('.hits').first().locator('a')).toHaveCount(5)
  await expect(tree(page).locator('.hits p').first()).toContainText('4')
})

test('reads the tree again when the reader comes back to the tab', async ({
  page,
  context,
  file,
}) => {
  const url = await file('a.md', '# A\n')
  await write(new URL('.', url), { '.git/HEAD': '' })
  await page.goto(url)
  await page.locator('.sidebar-tabs button').nth(1).click()
  await expect(names(page)).toHaveText(['a.md'])
  await write(new URL('.', url), { 'b.md': '# B\n' })
  const other = await context.newPage()
  await other.bringToFront()
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(names(page)).toHaveText(['a.md', 'b.md'])
})

test('brings back earlier searches with the arrow keys', async ({ page, context, file }) => {
  const url = await file('a.md', '# A\n')
  const root = new URL('.', url)
  await write(root, {
    'one/.git/HEAD': '',
    'one/a.md': 'apple\n',
    'one/docs/b.md': 'banana\n',
    'two/.git/HEAD': '',
    'two/c.md': 'cherry\n',
  })
  await search(page, new URL('one/a.md', root).href)
  await field(page).fill('apple')
  await field(page).press('Enter')

  // While it is empty, the field says what it is for, and how to go back once the reader is in it.
  await field(page).fill('')
  await expect(field(page)).toHaveAttribute('placeholder', /↑ ↓/)
  await field(page).blur()
  await expect(field(page)).toHaveAttribute('placeholder', /Markdown/)
  await field(page).focus()
  await expect(field(page)).toHaveAttribute('placeholder', /↑ ↓/)

  // Going to what was found is enough, too.
  await field(page).fill('banana')
  await hits(page).first().click()
  await expect(page).toHaveURL(/b\.md$/)
  await expect(field(page)).toHaveValue('banana')

  await field(page).fill('dra')
  await field(page).press('ArrowUp')
  await expect(field(page)).toHaveValue('banana')
  await expect(hits(page)).toHaveText(['banana'])
  await field(page).press('ArrowUp')
  await expect(field(page)).toHaveValue('apple')
  await expect(hits(page)).toHaveText(['apple'])
  // There is nothing older.
  await field(page).press('ArrowUp')
  await field(page).press('ArrowDown')
  await expect(field(page)).toHaveValue('banana')
  // Pressed quickly, no step is lost.
  await field(page).evaluate((input) => {
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowUp'])
      input.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }))
  })
  await expect(field(page)).toHaveValue('apple')
  await field(page).press('ArrowDown')
  await expect(field(page)).toHaveValue('banana')
  // In the end comes what the reader was writing, and nothing after it.
  await field(page).press('ArrowDown')
  await expect(field(page)).toHaveValue('dra')
  await field(page).press('ArrowDown')
  await expect(field(page)).toHaveValue('dra')

  // Another tab has them, another project does not, and the folder around both has all.
  await field(page).fill('')
  const other = await context.newPage()
  await search(other, new URL('two/c.md', root).href)
  await field(other).press('ArrowUp')
  await other.waitForTimeout(200)
  await expect(field(other)).toHaveValue('')
  await expect(field(other)).toHaveAttribute('placeholder', /Markdown/)
  await field(other).fill('cherry')
  await field(other).press('Enter')
  await field(other).fill('')
  await other.locator('.tree-head .text-button').click()
  await field(other).focus()
  await field(other).press('ArrowUp')
  await expect(field(other)).toHaveValue('cherry')
  await field(other).press('ArrowUp')
  await expect(field(other)).toHaveValue('banana')
  // Only in memory, and only in its place.
  const kept = await (
    await background(context)
  ).evaluate(async () => {
    const { session, local } = chrome.storage
    const places = await Promise.all([session, local].map((area) => area.get(null)))
    const hasIt = ([key, value]: [string, unknown]) =>
      !/^(tab|reading):/.test(key) && JSON.stringify(value).includes('cherry')
    return places.map((place) =>
      Object.entries(place)
        .filter(hasIt)
        .map(([key]) => key),
    )
  })
  expect(kept).toEqual([['searches'], []])
})

test('remembers a search when the reader stops writing', async ({ page, context, file }) => {
  const url = await file('a.md', 'apple\n')
  await write(new URL('.', url), { '.git/HEAD': '' })
  await search(page, url)
  const kept = async () =>
    (await background(context)).evaluate(async () => {
      const { searches = [] } = await chrome.storage.session.get<any>('searches')
      return searches.map(({ text }: { text: string }) => text)
    })
  await field(page).pressSequentially('app')
  await expect.poll(kept).toEqual(['app'])
  // It has become the beginning of another.
  await field(page).pressSequentially('le')
  await expect.poll(kept).toEqual(['apple'])
  await field(page).fill('app')
  await expect.poll(kept).toEqual(['apple', 'app'])
  // This one was meant.
  await field(page).press('Enter')
  await field(page).pressSequentially('ly')
  await expect.poll(kept).toEqual(['apple', 'app', 'apply'])
  // It is still known as meant when the reader comes by it again.
  await field(page).fill('app')
  await expect.poll(kept).toEqual(['apple', 'apply', 'app'])
  await field(page).pressSequentially('s')
  await expect.poll(kept).toEqual(['apple', 'apply', 'app', 'apps'])
})

test('leaves the arrow keys to the reader who is writing Japanese', async ({ page, file }) => {
  const url = await file('a.md', 'りんご\n')
  await write(new URL('.', url), { '.git/HEAD': '' })
  await search(page, url)
  await field(page).fill('りんご')
  await field(page).press('Enter')
  await field(page).fill('み')
  const isLeft = await field(page).evaluate((input) =>
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', isComposing: true, cancelable: true }),
    ),
  )
  expect(isLeft).toBe(true)
  await page.waitForTimeout(200)
  await expect(field(page)).toHaveValue('み')
})

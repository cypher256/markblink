import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { BrowserContext, Page } from '@playwright/test'
import { background, expect, test } from './extension'

const save = (url: string, text: string) => writeFile(fileURLToPath(url), text)
const inline = (page: Page) => page.locator('.inline-button')
const side = (page: Page) => page.locator('.compare-button')
const done = (page: Page) => page.locator('.toolbar .check-button')
const rows = (page: Page, kind: string) => page.locator(`.compare-row[data-kind=${kind}]`)
const both = (page: Page, kind: string) => rows(page, kind).locator('.compare-cell')
const filler = (name: string) => Array.from({ length: 40 }, (_, i) => `${name} ${i}\n\n`).join('')

/** Waits until a document was read, and is remembered with all of its pictures. */
const isRead = (context: BrowserContext, text: string, pictures = 0) =>
  expect
    .poll(async () =>
      (await background(context)).evaluate(async (text) => {
        const all = Object.entries(await chrome.storage.session.get<Record<string, any>>(null))
        const found = all.find(
          ([key, value]) => key.startsWith('reading:') && JSON.stringify(value).includes(text),
        )
        return found ? Object.keys(found[1].known.pictures).length : -1
      }, text),
    )
    .toBe(pictures)

const box = (width: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="90"><rect width="9" height="9"/></svg>`
/** How wide the pictures are, once all of them are there. */
const widths = (page: Page, selector: string) =>
  page
    .locator(selector)
    .evaluateAll((images) => images.map((image) => (image as HTMLImageElement).naturalWidth))

test('shows the old version above the new one, or beside it', async ({ page, context, file }) => {
  const text = (price: string, step: string, limit: string, last: string) =>
    `# A\n\n${filler('Same')}The price is **${price}** yen.\n\n1. one\n2. two\n   - ${step}\n\n| h | i |\n|---|---|\n| x | ${limit} |\n\n${last}\n`
  const url = await file('a.md', text('100', 'inner step', '1', 'This will be gone.'))
  await page.goto(url)
  await isRead(context, 'will be gone')
  await save(url, text('120', 'inner step, more', '2', '### New'))
  await expect(page.locator('article h3')).toBeAttached()

  await side(page).click()
  await expect(page.locator('article')).toBeHidden()
  await expect(side(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(both(page, 'changed')).toHaveText([
    'The price is 100 yen.',
    'The price is 120 yen.',
    'inner step',
    'inner step, more',
    /x\s*1/,
    /x\s*2/,
  ])
  await expect(both(page, 'gone')).toHaveText(['This will be gone.', ''])
  // When it was, once for changes that follow each other.
  const times = page.locator('.compare-time')
  await expect(times).toHaveText([/\d:\d\d/, /\d:\d\d/, /\d:\d\d/])
  await expect(rows(page, 'gone').locator('.compare-time')).toHaveCount(0)
  await expect(both(page, 'new')).toHaveText(['', 'New'])
  // An item keeps its place in the list, and its number.
  await expect(both(page, 'changed').nth(3).locator('ol[start="2"] > li > ul > li')).toHaveCount(1)
  const words = (name: string) =>
    page.evaluate(
      (name) => [...(CSS.highlights.get(name) as unknown as Set<Range>)].map(String),
      name,
    )
  await expect.poll(() => words('markblink-gone')).toEqual(['100', '1'])
  await expect.poll(() => words('markblink-added')).toEqual(['120', ', more', '2'])
  // The names of both are over them, in their colors.
  const titles = page.locator('.compare-title')
  const colors = (locator: typeof titles) =>
    locator.evaluateAll((all) => all.map((one) => getComputedStyle(one).backgroundColor))
  await expect(titles).toHaveCount(2)
  const boxes = async () => {
    const [old, now] = [both(page, 'changed').nth(0), both(page, 'changed').nth(1)]
    return [(await old.boundingBox())!, (await now.boundingBox())!] as const
  }
  const [left, right] = await boxes()
  expect(right.x).toBeGreaterThan(left.x + left.width)
  expect(right.y).toBe(left.y)
  expect((await titles.nth(0).boundingBox())!.x).toBe(left.x)
  expect((await titles.nth(1).boundingBox())!.x).toBe(right.x)
  expect(await colors(titles)).toEqual((await colors(both(page, 'changed'))).slice(0, 2))

  await inline(page).click()
  const [above, below] = await boxes()
  expect(below.x).toBe(above.x)
  expect(below.y).toBeGreaterThanOrEqual(above.y + above.height)
  await expect(titles.nth(0)).toBeVisible()
  await expect(titles.nth(1)).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  await expect(titles.nth(0)).toBeVisible()
  expect((await titles.nth(0).boundingBox())!.y).toBeLessThan(20)
  await page.emulateMedia({ media: 'screen' })

  // What is far from any change can be unfolded, with a key, too.
  await expect(rows(page, 'same').filter({ hasText: 'Same 3' }).first()).toBeVisible()
  await expect(page.locator('.compare').getByText('Same 2', { exact: true })).toHaveCount(0)
  await page.locator('.compare-fold').focus()
  await page.keyboard.press('Enter')
  await expect(rows(page, 'same').getByText('Same 2', { exact: true })).toHaveCount(2)
  await expect(page.locator('.compare-fold')).toHaveCount(0)

  // Pressed again, it leads back to the document.
  await inline(page).click()
  await expect(page.locator('article')).toBeVisible()
  await expect(page.locator('.compare')).toBeHidden()
  await expect(page.locator('article').getByText('The price is')).toBeInViewport()
})

test('compares pictures that were drawn again under the same name', async ({
  page,
  context,
  file,
}) => {
  const url = await file('a.md', '# A\n\n![one](one.svg)\n\n![two](two.png)\n\n![late](late.svg)\n')
  await file('one.svg', box(200))
  const draw = async (width: number) => {
    const address = await page.evaluate((width) => {
      const canvas = document.createElement('canvas')
      ;[canvas.width, canvas.height] = [width, 90]
      return canvas.toDataURL('image/png')
    }, width)
    await file('two.png', Buffer.from(address.split(',')[1]!, 'base64'))
  }
  await draw(300)
  await page.goto(url)
  await isRead(context, 'two.png', 3)
  await expect(page.locator('article [data-markblink-new]')).toHaveCount(0)

  // While the reader looks on, and after they come back.
  await file('one.svg', box(210))
  await expect(page.locator('article [data-markblink-new]')).toHaveCount(1)
  // And back again.
  await file('one.svg', box(200))
  await expect(page.locator('article [data-markblink-new]')).toHaveCount(0)
  await file('one.svg', box(210))
  await expect(page.locator('article [data-markblink-new]')).toHaveCount(1)
  await page.goto('about:blank')
  await draw(310)
  await file('late.svg', box(410))
  await page.goto(url)
  await expect(page.locator('article [data-markblink-new]')).toHaveCount(3)

  await page.locator('.next-button').click()
  await expect.poll(() => widths(page, '.change-note img')).toEqual([200])
  await side(page).click()
  await expect(rows(page, 'changed')).toHaveCount(3)
  await expect.poll(() => widths(page, '.compare img')).toEqual([200, 210, 300, 310, 410])
  await expect(page.locator('.compare .picture-lost')).toHaveCount(1)
  // The old one is a copy, and the file has only the new one.
  await expect(page.locator('.compare img').nth(2)).toHaveAttribute('src', /^data:image\/webp/)
  // They can be looked at closely.
  await page.locator('.compare .image-button').first().click()
  await expect(page.locator('dialog.zoom img')).toBeVisible()
  await page.keyboard.press('Escape')

  // All of them were on the screen, also after the page is loaded again.
  const unseen = page.locator('.toolbar-changes[data-unseen]')
  await expect(unseen).toHaveCount(0)
  await expect
    .poll(async () =>
      (await background(context)).evaluate(async () => {
        const all = Object.entries(await chrome.storage.session.get<Record<string, any>>(null))
        const [, { marks }] = all.find(([key]) => key.startsWith('progress:'))!
        return marks.filter(([, , isSeen]: [string, number, boolean]) => isSeen).length
      }),
    )
    .toBe(3)
  await page.setViewportSize({ width: 1280, height: 60 })
  await page.reload()
  await expect(page.locator('article [data-markblink-new]')).toHaveCount(3)
  await expect(page.locator('.toolbar-changes')).toBeVisible()
  await expect(unseen).toHaveCount(0)
  await expect(page.locator('.compare')).toBeVisible()

  await done(page).click()
  await expect(page.locator('article')).toBeVisible()
  await expect(page.locator('article [data-markblink-new]')).toHaveCount(0)
})

test('follows the file and the buttons while both versions are shown', async ({
  page,
  context,
  file,
}) => {
  const text = (first: string, last: string) => `# A\n\n${first}\n\n${filler('Same')}${last}\n`
  const url = await file('a.md', text('First', 'Last'))
  await file('b.md', '# B\n')
  await page.goto(url)
  await isRead(context, 'Same 39')
  await save(url, text('First, new', 'Last, new'))
  await expect(page.locator('article [data-markblink-new]')).toHaveText(['First, new', 'Last, new'])
  await inline(page).click()
  await expect(rows(page, 'changed')).toHaveCount(2)
  await page.locator('.compare-fold').click()

  await page.locator('.next-button').click()
  await expect(rows(page, 'changed').last()).toBeInViewport()
  await page.locator('.next-button').click()
  await expect(rows(page, 'changed').first()).toBeInViewport()

  await save(url, text('First, newer', 'Last, new'))
  await expect(both(page, 'changed').nth(1)).toHaveText('First, newer')

  // Anything else that is shown takes the place of both.
  const chosen = page.locator('.toolbar-view [aria-pressed=true]')
  await page.keyboard.press('Alt+Shift+U')
  await expect(page.locator('.source')).toBeVisible()
  await expect(page.locator('.compare')).toBeHidden()
  await expect(chosen).toHaveClass(/source-button/)
  await page.keyboard.press('Alt+Shift+C')
  await expect(page.locator('.source')).toBeHidden()
  await expect(page.locator('.compare')).toBeVisible()
  await expect(chosen).toHaveClass(/compare-button/)
  await page.keyboard.press('Alt+Shift+V')
  await expect(page.locator('article')).toBeVisible()
  await expect(page.locator('.compare')).toBeHidden()
  await expect(chosen).toHaveClass(/read-button/)
  await page.keyboard.press('Alt+Shift+C')
  await expect(page.locator('.compare')).toBeVisible()
  await page.locator('.outline a').first().click()
  await expect(page.locator('article h1')).toBeInViewport()
  await expect(page.locator('.compare')).toBeHidden()

  // A saved file has the document in it, whatever is shown.
  await page.keyboard.press('Alt+Shift+D')
  await expect(page.locator('.compare')).toBeVisible()
  const saving = page.waitForEvent('download')
  await page.keyboard.press('Alt+Shift+H')
  const saved = await context.newPage()
  await saved.setContent(await readFile(await (await saving).path(), 'utf8'))
  await expect(saved.locator('article h1')).toBeVisible()
})

test('stacks both versions in a narrow window, and runs nothing from the old one', async ({
  page,
  context,
  file,
}) => {
  const url = await file('a.md', '# A\n\nOld text\n')
  await page.setViewportSize({ width: 400, height: 700 })
  await page.goto(url)
  await isRead(context, 'Old text')
  await page.goto('about:blank')
  await (
    await background(context)
  ).evaluate(async () => {
    const all = Object.entries(await chrome.storage.session.get<Record<string, any>>(null))
    const [key, reading] = all.find(([key]) => key.startsWith('reading:'))!
    reading.known.passages[1][1] =
      '<p>Old text<img src="x" onerror="document.title=1"><iframe srcdoc="x"></iframe></p>'
    await chrome.storage.session.set({ [key]: reading })
  })
  await save(url, '# A\n\nOld text, new\n')
  await page.goto(url)
  await expect(page.locator('.toolbar-changes')).toBeVisible()
  await page.keyboard.press('Alt+Shift+C')
  const [old, now] = [both(page, 'changed').nth(0), both(page, 'changed').nth(1)]
  await expect(now).toHaveText('Old text, new')
  await expect(old.locator('[onerror], iframe')).toHaveCount(0)
  expect((await now.boundingBox())!.x).toBe((await old.boundingBox())!.x)
  const sticksOut = () => {
    const { scrollWidth, clientWidth } = document.documentElement
    return scrollWidth - clientWidth
  }
  expect(await page.evaluate(sticksOut)).toBe(0)
  for (const name of ['changes', 'end'])
    await expect(page.locator(`.toolbar-${name}`)).toBeInViewport({ ratio: 1 })
  expect(await page.title()).toBe('A')
  // Both lines of the header are above the text.
  const [header, first] = [page.locator('.toolbar'), page.locator('.compare-title').first()]
  const { y, height } = (await header.boundingBox())!
  expect(y + height).toBeLessThan((await first.boundingBox())!.y)
})

test('compares as soon as the button is there, before the file was looked at', async ({
  page,
  context,
  file,
}) => {
  // Chrome only takes a text for UTF-8 when not all of it is ASCII. Else, the file is read at once.
  const url = await file('a.md', '# 題\n\nOld text\n')
  await page.goto(url)
  await isRead(context, 'Old text')
  await page.goto('about:blank')
  await save(url, '# 題\n\nOld text, new\n')
  await (
    await background(context)
  ).evaluate(() => {
    const world = globalThis as any
    const load = fetch
    const held = new Promise((resolve) => (world.release = resolve))
    world.fetch = async (url: string) => {
      if (url.endsWith('a.md')) await held
      return load(url)
    }
  })
  await page.goto(url)
  await side(page).click()
  await expect(both(page, 'changed')).toHaveText(['Old text', 'Old text, new'])
  await expect(page.locator('.compare-time')).toHaveCount(0)
  await (await background(context)).evaluate(() => (globalThis as any).release())
  await expect(page.locator('.compare-time')).toHaveText([/\d:\d\d/])
  await expect(page.locator('.toolbar-changes')).toBeVisible()
})

test('opens the next changed document in the way that was chosen last', async ({
  page,
  context,
  file,
}) => {
  const url = await file('a.md', '# A\n\nOld text\n')
  const other = await file('b.md', '# B\n\nOld words\n')
  for (const [address, text] of [
    [url, 'Old text'],
    [other, 'Old words'],
  ] as const) {
    await page.goto(address)
    await isRead(context, text)
  }
  const chosen = async () =>
    (await background(context)).evaluate(
      async () => (await chrome.storage.sync.get('changesAs'))['changesAs'],
    )
  await page.goto('about:blank')
  await save(url, '# A\n\nOld text, new\n')
  await save(other, '# B\n\nOld words, new\n')
  await page.goto(url)
  await expect(side(page)).toBeVisible()
  await expect(page.locator('.compare')).toBeHidden()
  await side(page).click()
  await expect.poll(chosen).toBe('side')

  // Not when the address leads to a place in the text.
  await page.goto(`${other}#b`)
  await expect(side(page)).toBeVisible()
  await expect(page.locator('.compare')).toBeHidden()
  await page.goto('about:blank')
  await page.goto(other)
  await expect(both(page, 'changed')).toHaveText(['Old words', 'Old words, new'])
  await expect(side(page)).toHaveAttribute('aria-pressed', 'true')
  // Being done with the changes is not another choice.
  await done(page).click()
  await expect(page.locator('article')).toBeVisible()
  expect(await chosen()).toBe('side')
  // Nothing takes away the text that is being read.
  await save(other, '# B\n\nOld words, newer\n')
  await expect(page.locator('article [data-markblink-new]')).toHaveText(['Old words, newer'])
  await expect(side(page)).toBeVisible()
  await expect(page.locator('.compare')).toBeHidden()

  await side(page).click()
  await side(page).click()
  await expect.poll(chosen).toBe('text')
  await expect(page.locator('article')).toBeVisible()
})

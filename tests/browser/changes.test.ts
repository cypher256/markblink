import { mkdir, rename, utimes, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { BrowserContext, Locator, Page } from '@playwright/test'
import { background, expect, hear, test } from './extension'

const filler = (name: string) => Array.from({ length: 60 }, (_, i) => `${name} ${i}\n\n`).join('')
const save = (url: string, text: string) => writeFile(fileURLToPath(url), text)
const marked = (page: Page) => page.locator('article [data-markblink-new]')
const gone = (page: Page) => page.locator('article [data-markblink-gone]')
const bar = (page: Page) => page.locator('.toolbar-changes')
const next = (page: Page) => page.locator('.next-button')
const previous = (page: Page) => page.locator('.previous-button')
const done = (page: Page) => page.locator('.toolbar .check-button')
/** How many changes there are, and how many of them the reader has not seen. */
const counts = async (page: Page, all: number, unseen?: number) => {
  const numbers = async () => (await bar(page).locator('span').textContent())?.match(/\d+/g)
  await expect.poll(numbers).toEqual([all, ...(unseen ? [unseen] : [])].map(String))
}

/** Waits until the page has looked at the file once more, and found it as it was. */
const pause = async (context: BrowserContext) =>
  (await background(context)).evaluate(
    () =>
      new Promise<void>((resolve) => {
        let looks = 0
        chrome.runtime.onMessage.addListener(function listen({ request }) {
          // The look at a page that was just opened says nothing yet, and the last one is over when
          // the next one starts.
          if (request !== 'modified' || ++looks < 3) return
          chrome.runtime.onMessage.removeListener(listen)
          resolve()
        })
      }),
  )

test('marks what is new when the file changes, and nothing before', async ({
  page,
  context,
  file,
}) => {
  const url = await file('a.md', '# A\n\nOne\n\nTwo\n\nThree\n')
  await page.goto(url)
  await expect(page.locator('article p')).toHaveCount(3)
  await expect(marked(page)).toHaveCount(0)

  await save(url, '# A\n\nOne\n\nTwo, changed\n\nThree\n\nFour\n')
  await expect(marked(page)).toHaveText(['Two, changed', 'Four'])
  await expect(marked(page).first()).not.toHaveCSS('box-shadow', 'none')
  // Both are on the screen, so nothing is left to see.
  await counts(page, 2)

  await pause(context)
  // They stay with the next change, although they have been seen.
  await save(url, '# A\n\nOne, changed\n\nTwo, changed\n\nThree\n\nFour\n')
  await expect(marked(page)).toHaveText(['One, changed', 'Two, changed', 'Four'])

  await done(page).click()
  await expect(marked(page)).toHaveCount(0)
  await pause(context)
  // A line above the next paragraph says that something is gone.
  await save(url, '# A\n\nOne, changed\n\nThree\n\nFour\n')
  await expect(gone(page)).toHaveText(['Three'])
  await expect(marked(page)).toHaveCount(0)
  await counts(page, 1)

  await pause(context)
  await done(page).click()
  await page.reload()
  await expect(page.locator('article p')).toHaveCount(3)
  await expect(bar(page)).toBeHidden()
  await expect(gone(page)).toHaveCount(0)
})

test('marks the headings in the contents whose text has changed', async ({
  page,
  context,
  file,
}) => {
  const text = (one: string, two: string, three: string) =>
    `Above\n\n# Title\n\n## One\n\n${one}\n\n## Two\n\n${two}\n\n### Three\n\n${three}\n\n## Four\n\nEnd\n`
  const url = await file('a.md', text('First', 'Second\n\nGone', '- a\n- b'))
  const links = (change: string) => page.locator(`.outline a[data-changed='${change}']`)
  await page.goto(url)
  await expect(page.locator('.outline a')).toHaveCount(5)
  await pause(context)
  await expect(page.locator('.outline a[data-changed]')).toHaveCount(0)

  await save(url, text('First', 'Second\n\nGone', '- a\n- c'))
  await expect(links('new')).toHaveText(['Three'])
  await expect(links('new')).not.toHaveCSS('box-shadow', 'none')
  await pause(context)
  // What is gone was at the end of `Two`, and not in `Three`, which comes after it.
  await save(url, text('First', 'Second', '- a\n- c'))
  await expect(links('gone')).toHaveText(['Two'])
  await expect(links('new')).toHaveText(['Three'])

  // They come back with the marks in the text, and go with them.
  await pause(context)
  await page.reload()
  await expect(links('gone')).toHaveText(['Two'])
  await expect(links('new')).toHaveText(['Three'])
  await done(page).click()
  await expect(page.locator('.outline a[data-changed]')).toHaveCount(0)

  // The heading itself, and the text above the first one.
  await pause(context)
  const other = text('First', 'Second', '- a\n- c').replace('## Four', '## Four, too')
  await save(url, other.replace('Above', 'Above all'))
  await expect(links('new')).toHaveText(['Title', 'Four, too'])

  // Nothing is left below the last one.
  await done(page).click()
  await pause(context)
  await save(url, other.replace('Above', 'Above all').replace('\n\nEnd', ''))
  await expect(links('gone')).toHaveText(['Four, too'])
})

test('lights up the count once for each change, and not when the page opens', async ({
  page,
  context,
  file,
}) => {
  const url = await file('a.md', '# A\n\n![picture](one.svg)\n')
  const box = (width: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="9"/>`
  const picture = await file('one.svg', box(200))
  // At once, because a file that is empty for a moment may count as another change.
  const replace = async (url: string, text: string) => {
    await save(`${url}.new`, text)
    // Windows refuses it while Chrome reads the file.
    await expect(() => rename(fileURLToPath(`${url}.new`), fileURLToPath(url))).toPass()
  }
  let flashes = 0
  const session = await context.newCDPSession(page)
  session.on('Animation.animationStarted', ({ animation }) => {
    if (animation.type === 'WebAnimation') flashes++
  })
  await session.send('Animation.enable')
  await page.goto(url)
  await expect(page.locator('article img')).toBeVisible()
  await pause(context)
  const text = (words: string) => `# A\n\n![picture](one.svg)\n\n${words}\n`
  await replace(url, text('One'))
  await expect.poll(() => flashes).toBe(1)
  await pause(context)
  await replace(picture, box(300))
  await expect.poll(() => flashes).toBe(2)

  // The marks come back, but nothing has changed just now.
  await pause(context)
  await page.reload()
  await counts(page, 2)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await replace(url, text('Two'))
  await expect(marked(page).last()).toHaveText('Two')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await replace(url, text('Three'))
  await expect.poll(() => flashes).toBe(3)
  await pause(context)
  expect(flashes).toBe(3)
})

test('marks single items of a list and rows of a table', async ({ page, context, file }) => {
  const url = await file(
    'a.md',
    '- [ ] one\n- two\n  - inner a\n  - inner b\n- three\n\n| h |\n|---|\n| x |\n| y |\n',
  )
  await page.goto(url)
  await expect(page.locator('article li')).toHaveCount(5)
  await save(
    url,
    '- [x] one\n- two\n  - inner a\n  - inner new\n- three\n\n| h |\n|---|\n| x |\n| z |\n',
  )
  await expect(marked(page)).toHaveText(['one', 'inner new', 'z'])

  await pause(context)
  await done(page).click()
  // The empty lines change how the list looks, not what it says.
  await save(
    url,
    '- [x] one\n\n- two\n  - inner a\n  - inner new\n\n- three\n\n- four\n\n| h |\n|---|\n| x |\n| z |\n',
  )
  await expect(marked(page)).toHaveText(['four'])

  await pause(context)
  await done(page).click()
  // One more of the same is new, too.
  await save(
    url,
    '- [x] one\n- two\n- three\n- four\n- four\n\n| h |\n|---|\n| x |\n| z |\n| x |\n',
  )
  await expect(marked(page)).toHaveText(['four', 'x'])
})

test('leads to the changes off the screen, without moving by itself', async ({ page, file }) => {
  const text = (first: string, last: string) =>
    `# A\n\n${first}\n\n${filler('Before')}Middle\n\n${filler('After')}${last}\n`
  const url = await file('a.md', text('First', 'Last'))
  await page.goto(url)
  const middle = page.locator('article p', { hasText: 'Middle' })
  await middle.evaluate((element) => element.scrollIntoView())
  const place = () => middle.evaluate((element) => Math.round(element.getBoundingClientRect().top))
  const before = await place()

  await save(url, text('First, new', 'Last, new'))
  await expect(marked(page)).toHaveText(['First, new', 'Last, new'])
  await counts(page, 2, 2)
  expect(Math.abs((await place()) - before)).toBeLessThan(5)

  await next(page).click()
  await expect(page.locator('article').getByText('Last, new')).toBeInViewport()
  await counts(page, 2, 1)

  // Around to the other end, and back.
  await next(page).click()
  await expect(page.locator('article').getByText('First, new')).toBeInViewport()
  await counts(page, 2)
  await previous(page).click()
  await expect(page.locator('article').getByText('Last, new')).toBeInViewport()
  await previous(page).click()
  await expect(page.locator('article').getByText('First, new')).toBeInViewport()
  await expect(marked(page)).toHaveCount(2)
})

test('adds up what has changed while the reader looks on', async ({ page, context, file }) => {
  const items = (a: string, b: string) => `- ${a}\n${filler('- x').replace(/\n\n/g, '\n')}- ${b}\n`
  const text = (first: string, a: string, b: string, last: string) =>
    `# A\n\n${first}\n\n${filler('Text')}${items(a, b)}\n${last}\n`
  const url = await file('a.md', text('First', 'a', 'b', 'Last'))
  await page.goto(url)
  await expect(page.locator('article li')).toHaveCount(62)

  await save(url, text('First', 'a, new', 'b', 'Last, new'))
  await expect(marked(page)).toHaveText(['a, new', 'Last, new'])
  await pause(context)
  await save(url, text('First', 'a, new', 'b, new', 'Last, new'))
  await expect(marked(page)).toHaveText(['a, new', 'b, new', 'Last, new'])
  await counts(page, 3, 3)

  await pause(context)
  // What is as it was before is not new.
  await save(url, text('First', 'a', 'b, new', 'Last'))
  await expect(marked(page)).toHaveText(['b, new'])
  await counts(page, 1, 1)
})

test('reaches a change far down in a long document', async ({ page, file }) => {
  const text = (line: string) =>
    `# A\n\n${filler('A').repeat(8)}${line}\n\n${filler('B').repeat(8)}`
  const url = await file('a.md', text('Old'))
  await page.goto(url)
  await expect(page.locator('article.long')).toBeVisible()
  await save(url, text('New'))
  // A file that is only half written has one change, too: its end is gone.
  await expect(marked(page)).toHaveText(['New'])
  await counts(page, 1, 1)
  await next(page).click()
  await expect(page.locator('article').getByText('New', { exact: true })).toBeInViewport()
  await counts(page, 1)
})

test('leaves the marks out of the source, of print and of saved files', async ({ page, file }) => {
  const text = (line: string) => `# A\n\nOne\n\n${filler('Text')}${line}\n`
  const url = await file('a.md', text('Old'))
  await page.goto(url)
  await expect(page.locator('article h1')).toBeVisible()
  await save(url, text('New').replace('One', 'One, new'))
  // Not only their number, which may be the same while the file is half written.
  await expect(marked(page)).toHaveText(['One, new', 'New'])
  await expect(bar(page)).toBeVisible()

  await page.keyboard.press('Alt+Shift+U')
  await expect(bar(page)).toBeHidden()
  await page.keyboard.press('Alt+Shift+U')
  await expect(bar(page)).toBeVisible()

  await page.emulateMedia({ media: 'print' })
  await expect(bar(page)).toBeHidden()
  await expect(marked(page).first()).toHaveCSS('box-shadow', 'none')
  await page.emulateMedia({ media: 'screen' })

  const saving = page.waitForEvent('download')
  await page.keyboard.press('Alt+Shift+H')
  const chunks: Buffer[] = []
  for await (const chunk of await (await saving).createReadStream()) chunks.push(chunk as Buffer)
  expect(Buffer.concat(chunks).toString()).not.toContain('<p data-markblink-new')
})

test('does not mark what was only missing while the file was written', async ({
  page,
  context,
  file,
}) => {
  const list = Array.from({ length: 50 }, (_, i) => `- Item ${i}\n`).join('')
  const text = (line: string) => `# A\n\n${line}\n\n${list}\n${filler('Text')}`
  const url = await file('a.md', text('Old'))
  await page.goto(url)
  await expect(page.locator('article p')).toHaveCount(61)
  await pause(context)
  await save(url, text('New').slice(0, 200))
  // At once, before the page looks at the file again.
  await page.waitForFunction(() => document.querySelectorAll('article p').length === 1)
  await save(url, text('New'))
  await expect(page.locator('article p')).toHaveCount(61)
  await expect(marked(page)).toHaveText(['New'])
})

/** A document whose first and last line change, so that one of them is off the screen. */
const long = (first: string, last: string) => `# A\n\n${first}\n\n${filler('Text')}${last}\n`

test('marks what has changed since the document was last read', async ({ page, context, file }) => {
  const url = await file('a.md', long('First', 'Last'))
  const other = await file('b.md', '# B\n')
  await page.goto(url)
  await expect(page.locator('article h1')).toHaveText('A')
  await pause(context)
  await page.goto(other)
  await expect(page.locator('article h1')).toHaveText('B')

  await save(url, long('First, new', 'Last, new'))
  await page.goto(url)
  await expect(marked(page)).toHaveText(['First, new', 'Last, new'])
  await counts(page, 2, 1)
  await pause(context)

  // Both stay until the reader has seen the last one, too.
  await page.reload()
  await expect(marked(page)).toHaveText(['First, new', 'Last, new'])
  await counts(page, 2, 1)
  await page.goto(other)
  await page.goBack()
  await expect(marked(page)).toHaveText(['First, new', 'Last, new'])
  await page.close()
  page = await context.newPage()
  await page.goto(url)
  await expect(marked(page)).toHaveText(['First, new', 'Last, new'])
  await counts(page, 2, 1)

  await next(page).click()
  await counts(page, 2)
  await pause(context)
  await page.reload()
  await expect(marked(page)).toHaveCount(2)
  await counts(page, 2)
  await pause(context)
  // Only the reader can say that they have read it.
  await page.goto(other)
  await page.goto(url)
  await expect(marked(page)).toHaveText(['First, new', 'Last, new'])
  await counts(page, 2)
  await pause(context)
  await done(page).click()
  await page.goto(other)
  await page.goto(url)
  await expect(page.locator('article h1')).toHaveText('A')
  await pause(context)
  await expect(marked(page)).toHaveCount(0)
})

test('has read a document in all tabs at once', async ({ page, context, file }) => {
  const url = await file('a.md', long('First', 'Last'))
  await page.goto(url)
  await expect(page.locator('article h1')).toHaveText('A')
  await pause(context)
  await save(url, long('First, new', 'Last, new'))
  await expect(marked(page)).toHaveText(['First, new', 'Last, new'])
  await pause(context)

  const second = await context.newPage()
  await second.goto(url)
  await expect(marked(second)).toHaveCount(2)
  await pause(context)
  await done(second).click()
  await expect(marked(second)).toHaveCount(0)
  const isKept = async () =>
    (await background(context)).evaluate(async () => {
      const all = Object.entries(await chrome.storage.session.get<Record<string, any>>(null))
      const [, progress] = all.find(([key]) => key.startsWith('progress:'))!
      return progress.marks.length === 0
    })
  await expect.poll(isKept).toBe(true)
  await expect(bar(second)).toBeHidden()

  await page.bringToFront()
  // Tabs in a test never hide each other, but Chrome tells a tab in this way that it is back.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(marked(page)).toHaveCount(0)
  await expect(bar(page)).toBeHidden()
})

test('tells when the document was read and when it changed', async ({ page, context, file }) => {
  const url = await file('a.md', long('First', 'Last'))
  await page.goto(url)
  await expect(page.locator('article h1')).toHaveText('A')
  await pause(context)
  // The page writes once more while it is left.
  const left = await hear(context, 'keepReading')
  await page.goto('about:blank')
  await left()
  await (
    await background(context)
  ).evaluate(async () => {
    const { storage } = chrome
    for (const [key, progress] of Object.entries(
      await storage.session.get<Record<string, any>>(null),
    )) {
      if (!key.startsWith('progress:')) continue
      progress.time = new Date(2026, 0, 2, 10, 42).getTime()
      await storage.session.set({ [key]: progress })
    }
  })
  await save(url, long('First', 'Last, new'))
  await utimes(fileURLToPath(url), new Date(), new Date(2026, 0, 3, 14, 5))
  await page.goto(url)
  // The language of the tests is that of the computer.
  await expect(bar(page).locator('small')).toHaveText(/1\D2\D+10:42.+1\D3\D+(14|2):05/)
})

test('still knows what was read after an update', async ({ page, context, settings, file }) => {
  await page.bringToFront()
  const url = await file('a.md', long('First', 'Last'))
  await page.goto(url)
  await expect(page.locator('article p')).toHaveCount(62)
  await pause(context)
  await save(url, long('First', 'Last, new'))
  await expect(marked(page)).toHaveText(['Last, new'])

  // Also when the page has not yet looked at the file again.
  const loaded = page.waitForEvent('load')
  await settings.reload()
  await loaded
  await expect(marked(page)).toHaveText(['Last, new'])
  await save(url, long('First, new', 'Last, new'))
  await expect(marked(page)).toHaveText(['First, new', 'Last, new'])
  await page.locator('.compare-button').click()
  // Also what was there before the update.
  for (const old of ['First', 'Last'])
    await expect(page.locator('.compare-cell').getByText(old, { exact: true })).toHaveCount(1)
})

test('does not take a half-written file for one that was read', async ({ page, context, file }) => {
  const url = await file('a.md', long('First', 'Last'))
  await page.goto(url)
  await expect(page.locator('article p')).toHaveCount(62)
  await pause(context)
  await page.goto('about:blank')

  await save(url, long('First', 'Last').slice(0, 200))
  await page.goto(url)
  await expect(page.locator('article h1')).toHaveText('A')
  await save(url, long('First', 'Last, new'))
  await expect(marked(page)).toHaveText(['Last, new'])
})

test('has room for the buttons in a narrow window', async ({ page, file }) => {
  const url = await file('a.md', long('First', 'Last'))
  await page.setViewportSize({ width: 400, height: 700 })
  await page.goto(url)
  await expect(page.locator('article h1')).toHaveText('A')
  await save(url, long('First', 'Last, new'))
  await expect(bar(page)).toBeInViewport({ ratio: 1 })
  const sticksOut = () => {
    const { scrollWidth, clientWidth } = document.documentElement
    return scrollWidth - clientWidth
  }
  expect(await page.evaluate(sticksOut)).toBe(0)
})

test('keeps what was read only in memory', async ({ page, context, file }) => {
  const url = await file('secret-name.md', long('Secret text', 'Last'))
  await page.goto(url)
  await expect(page.locator('article h1')).toHaveText('A')
  await pause(context)
  const kept = await (
    await background(context)
  ).evaluate(async () => {
    const { session, local, sync } = chrome.storage
    return Promise.all(
      [session, local, sync].map(async (area) => JSON.stringify(await area.get(null))),
    )
  })
  expect(kept[0]).toContain('Secret text')
  expect(kept[0]).not.toContain('secret-name')
  expect(kept[1]! + kept[2]!).not.toMatch(/secret/i)
})

test('tells beside a line what was there before', async ({ page, context, file }) => {
  const url = await file(
    'a.md',
    '# A\n\nThe price is 100 yen.\n\nAsk <b>Anna</b> &lt;b&gt;.\n\nMiddle\n\n- one\n- two\n- [ ] Write\n\n| h |\n|---|\n| Total 1 |\n',
  )
  await page.goto(url)
  await expect(page.locator('article li')).toHaveCount(3)
  await pause(context)
  await page.goto('about:blank')
  await save(
    url,
    '# A\n\nThe price is 120 yen.\n\nMiddle\n\n- one\n- two and more\n- Entirely different\n- [x] Write\n\n| h |\n|---|\n| Total 2 |\n',
  )
  await page.goto(url)
  await expect(marked(page)).toHaveCount(5)
  const note = page.locator('.change-note')
  /** Points at the line, which is beside the passage. */
  const point = async (passage: Locator, y = 0.5) => {
    const box = (await passage.boundingBox())!
    const left = await passage.evaluate((element) => (element.matches('li') ? 32 : 11))
    const x = (await passage.evaluate((element) => element.matches('tr'))) ? 1 : -left
    await page.mouse.move(box.x + x, box.y + box.height * y)
  }
  await expect(note).toBeHidden()
  await point(marked(page).nth(0))
  await expect(note.locator('.change-text')).toHaveText('The price is 100120 yen.')
  await expect(note.locator('del')).toHaveText('100')
  await expect(note.locator('ins')).toHaveText('120')
  await expect(note.locator('.change-head')).toHaveText(/\d:\d\d/)

  // The text in the paragraph is for reading and selecting.
  await page.mouse.move(700, 300)
  await expect(note).toBeHidden()

  // What is gone, as text and nothing else.
  await point(gone(page), 0)
  await expect(note.locator('del')).toHaveText('Ask Anna <b>.')
  await expect(note.locator('b')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(note).toBeHidden()

  await point(marked(page).nth(1))
  await expect(note.locator('ins')).toHaveText(' and more')
  await point(marked(page).nth(2))
  await expect(note.locator('.change-head')).toBeVisible()
  await expect(note.locator('.change-text')).toHaveCount(0)
  await point(marked(page).nth(3))
  await expect(note.locator('del')).toHaveText('☐')
  await expect(note.locator('ins')).toHaveText('☑')
  await point(marked(page).nth(4))
  await expect(note.locator('del')).toHaveText('1')

  // The buttons tell it, too.
  await page.mouse.move(700, 700)
  await next(page).click()
  await expect(note).toBeVisible()
  await done(page).click()
  await expect(note).toBeHidden()
  await expect(gone(page)).toHaveCount(0)
})

test('shows in the tree which documents have changed', async ({ page, context, file }) => {
  test.slow()
  // Times of files have whole seconds, so these are clearly before and after the browser started.
  const at = (url: string, minutes: number) => {
    const time = new Date(Date.now() + minutes * 60_000)
    return utimes(fileURLToPath(url), time, time)
  }
  const url = await file('a.md', '# A\n')
  const read = await file('read.md', '# Read\n')
  const never = await file('never.md', '# Never\n')
  const same = await file('same.md', '# Same\n')
  // The tree starts here.
  await mkdir(new URL('.git', url))
  await file('.git/HEAD', '')
  await mkdir(new URL('sub/deep', url), { recursive: true })
  const deep = await file('sub/deep/d.md', '# Deep\n')
  for (const one of [url, read, never, same, deep]) await at(one, -60)
  for (const [address, title] of [
    [deep, 'Deep'],
    [read, 'Read'],
  ] as const) {
    await page.goto(address)
    await expect(page.locator('article h1')).toHaveText(title)
    await pause(context)
  }
  await page.goto(url)
  await page.locator('.sidebar-tabs button').nth(1).click()
  const documents = page.locator('.tree li > a')
  await expect(documents).toHaveText(['a.md', 'never.md', 'read.md', 'same.md'])
  const changed = page.locator('.tree [data-changed]')
  await expect(changed).toHaveCount(0)

  // The open tree follows on its own.
  await save(read, '# Read, new\n')
  await at(read, 10)
  await save(never, '# Never, new\n')
  await at(never, 10)
  await save(deep, '# Deep, new\n')
  await at(deep, 10)
  await documents.nth(3).focus()
  // Not the one that was never read, because nobody could tell what has changed in it.
  // The busier the computer, the longer the tree rests between two looks.
  await expect(changed).toHaveText(['sub', 'read.md'], { timeout: 200_000 })
  await expect(documents.nth(3)).toBeFocused()
  // The dot goes down with the reader.
  const dot = (name: string) =>
    page
      .locator('.tree summary, .tree a')
      .filter({ hasText: name })
      .evaluate((row) => getComputedStyle(row, '::after').content.includes('●'))
  expect(await dot('sub')).toBe(true)
  await page.locator('.tree summary').filter({ hasText: 'sub' }).click()
  await expect.poll(() => dot('deep')).toBe(true)
  expect(await dot('sub')).toBe(false)

  // It stays with the document until the reader is done with it.
  await documents.filter({ hasText: 'read.md' }).click()
  await expect(page.locator('article h1')).toHaveText('Read, new')
  await expect(marked(page)).toHaveCount(1)
  await expect.poll(() => dot('read')).toBe(true)
  await done(page).click()
  await expect.poll(() => dot('read')).toBe(false)

  // The others stay when the reader goes from one document to another.
  await page.locator('.tree summary').filter({ hasText: 'deep' }).click()
  const deepest = documents.filter({ hasText: /^d\.md$/ })
  await deepest.click()
  await expect(marked(page)).toHaveText(['Deep, new'])
  await pause(context)
  await documents.filter({ hasText: 'same.md' }).click()
  await expect(page.locator('article h1')).toHaveText('Same')
  await expect(deepest).toHaveAttribute('data-changed')

  // Until all of them are taken for read at once, whatever another tab still knows.
  const second = await context.newPage()
  await second.goto(deep)
  await expect(marked(second)).toHaveText(['Deep, new'])
  await pause(context)
  await page.bringToFront()
  await page.locator('.tree .check-button').click()
  await expect(changed).toHaveCount(0)
  await expect(page.locator('.tree .check-button')).toBeHidden()
  // Tabs in a test never hide each other, but this is what one says when it is left.
  await second.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await second.close()
  await deepest.click()
  await expect(page.locator('article h1')).toHaveText('Deep, new')
  await pause(context)
  await expect(marked(page)).toHaveCount(0)
  await expect(bar(page)).toBeHidden()
  // A later change is new again.
  await save(deep, '# Deep, newer\n')
  await expect(marked(page)).toHaveText(['Deep, newer'])
})

/** Lets the tree look at once, as it does when the reader comes back to the tab. */
const lookAgain = (page: Page) =>
  page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')))

/** Shows the tree, and waits until the extension knows which documents are there. */
const meetTree = async (page: Page, context: BrowserContext) => {
  await page.locator('.sidebar-tabs button').nth(1).click()
  const worker = await background(context)
  const trees = () =>
    worker.evaluate(async () => {
      const { seen } = await chrome.storage.local.get<{ seen?: { trees: object } }>('seen')
      return Object.keys(seen?.trees ?? {}).length
    })
  await expect.poll(trees).toBe(1)
}

test('tells in the tree and in the header that a document is new', async ({
  page,
  context,
  file,
}) => {
  const at = (url: string, minutes: number) => {
    const time = new Date(Date.now() + minutes * 60_000)
    return utimes(fileURLToPath(url), time, time)
  }
  const url = await file('a.md', '# A\n')
  const never = await file('never.md', '# Never\n')
  const old = await file('old.md', '# Old\n')
  await mkdir(new URL('.git', url))
  await file('.git/HEAD', '')
  // Chrome shows an empty one in the same way as one that it cannot read.
  await mkdir(new URL('sub', url))
  for (const one of [url, never, old]) await at(one, -60)
  await page.goto(url)
  await meetTree(page, context)
  const documents = page.locator('.tree li > a')
  const changed = page.locator('.tree [data-changed]')
  await expect(documents).toHaveText(['a.md', 'never.md', 'old.md'])
  await expect(changed).toHaveCount(0)

  // One that is only moved is not new, and nobody knows what has changed in one never read.
  const added = await file('new.md', '# New\n\nText\n')
  await at(added, 10)
  const deep = await file('sub/deep.md', '# Deep\n')
  await at(deep, 10)
  await rename(fileURLToPath(old), fileURLToPath(new URL('moved.md', url)))
  await save(never, '# Never, other\n')
  await at(never, 10)
  await lookAgain(page)
  await expect(documents).toHaveText(['a.md', 'moved.md', 'never.md', 'new.md'])
  await expect(changed).toHaveText(['sub', 'new.md'])
  const newFile = await (
    await background(context)
  ).evaluate(() => chrome.i18n.getMessage('newFile'))
  await expect(changed.nth(1)).toHaveAttribute('title', new RegExp(`^new\\.md\n${newFile}\n`))

  // There is nothing to compare it with, and nowhere to go.
  await documents.filter({ hasText: 'new.md' }).click()
  await expect(page.locator('article h1')).toHaveText('New')
  await expect(bar(page).locator('span')).toHaveText(newFile)
  await expect(bar(page).locator('small')).toHaveText(/\d/)
  for (const button of [next(page), previous(page), page.locator('.compare-button')])
    await expect(button).toBeHidden()
  await expect(marked(page)).toHaveCount(0)
  // It stays until the reader is done with it, also when they only look at another one.
  await pause(context)
  await documents.filter({ hasText: 'a.md' }).click()
  await expect(page.locator('article h1')).toHaveText('A')
  await expect(bar(page)).toBeHidden()
  await lookAgain(page)
  await expect(changed).toHaveText(['sub', 'new.md'])
  await documents.filter({ hasText: 'new.md' }).click()
  await expect(bar(page).locator('span')).toHaveText(newFile)

  // What changes from now on can be compared.
  await pause(context)
  await save(added, '# New\n\nOther text\n')
  await counts(page, 1)
  await expect(next(page)).toBeVisible()
  await expect(marked(page)).toHaveText(['Other text'])
  await pause(context)
  const second = await context.newPage()
  await second.goto(added)
  await counts(second, 1)
  await page.bringToFront()
  await done(page).click()
  await expect(bar(page)).toBeHidden()
  await expect(changed).toHaveText(['sub'])
  // The other tab hears of it when the reader comes back.
  await lookAgain(second)
  await expect(bar(second)).toBeHidden()
  await expect(second.locator('html')).not.toHaveAttribute('data-new')
  await second.close()
  await page.reload()
  await expect(page.locator('article h1')).toHaveText('New')
  await expect(changed).toHaveText(['sub'])
  await expect(bar(page)).toBeHidden()

  // All of them at once, without opening any.
  await page.locator('.tree .check-button').click()
  await expect(changed).toHaveCount(0)
  await page.goto(deep)
  await expect(page.locator('article h1')).toHaveText('Deep')
  await pause(context)
  await expect(bar(page)).toBeHidden()
})

test('still knows which documents are new after an update', async ({
  page,
  context,
  settings,
  file,
}) => {
  const url = await file('a.md', '# A\n')
  await mkdir(new URL('.git', url))
  await file('.git/HEAD', '')
  await utimes(fileURLToPath(url), new Date(2026, 0, 1), new Date(2026, 0, 1))
  await page.goto(url)
  await meetTree(page, context)
  const added = await file('new.md', '# New\n')
  const later = new Date(Date.now() + 600_000)
  await utimes(fileURLToPath(added), later, later)
  await lookAgain(page)
  const changed = page.locator('.tree [data-changed]')
  await expect(changed).toHaveText(['new.md'])

  const loaded = page.waitForEvent('load')
  await settings.reload()
  await loaded
  await expect(page.locator('.tree li > a')).toHaveText(['a.md', 'new.md'])
  await expect(changed).toHaveText(['new.md'])
  // What was there before is still known, too.
  await page.goto(added)
  await expect(bar(page)).toBeVisible()
  await pause(context)
  await done(page).click()
  await expect(changed).toHaveCount(0)
})

test('forgets which documents were there when the browser starts again', async ({
  page,
  context,
  file,
}) => {
  const url = await file('a.md', '# A\n')
  await mkdir(new URL('.git', url))
  await file('.git/HEAD', '')
  await page.goto(url)
  await meetTree(page, context)
  const worker = await background(context)
  const keys = () => worker.evaluate(async () => Object.keys(await chrome.storage.local.get(null)))
  expect(await keys()).toContain('seen')
  await page.goto('about:blank')
  // Chrome cannot be restarted inside a test, so the event is sent by hand.
  await worker.evaluate(() => (chrome.runtime.onStartup as any).dispatch())
  await expect.poll(keys).not.toContain('seen')
})

test('does not call a document new in a folder that nobody looks into', async ({
  page,
  context,
  file,
}) => {
  const url = await file('a.md', '# A\n')
  await mkdir(new URL('.git', url))
  await file('.git/HEAD', '')
  await page.goto(url)
  await meetTree(page, context)
  await mkdir(new URL('node_modules', url))
  const installed = await file('node_modules/b.md', '# B\n')
  const time = new Date(Date.now() + 600_000)
  await utimes(fileURLToPath(installed), time, time)
  await page.goto(installed)
  await expect(page.locator('article h1')).toHaveText('B')
  await pause(context)
  await expect(bar(page)).toBeHidden()
})

test('keeps the dot and the button above the tree for a new picture, too', async ({
  page,
  context,
  file,
}) => {
  test.slow()
  const box = (width: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="9"/>`
  // Nobody ever sees the other picture.
  const text =
    '# A\n\n<picture><source media="print" srcset="two.svg"><img src="one.svg"></picture>\n'
  const url = await file('a.md', text)
  await file('b.md', '# B\n')
  await mkdir(new URL('.git', url))
  await file('.git/HEAD', '')
  const picture = await file('one.svg', box(200))
  await page.goto(url)
  await page.locator('.sidebar-tabs button').nth(1).click()
  const document = page.locator('.tree li > a').filter({ hasText: 'a.md' })
  await expect(document).toBeVisible()
  await pause(context)
  const hasDot = () =>
    document.evaluate((row) => getComputedStyle(row, '::after').content.includes('●'))
  const readAll = page.locator('.tree .check-button')
  await expect(readAll).toBeHidden()

  // The text stays as it was, and so does the time of its file.
  await save(picture, box(300))
  await expect(marked(page)).toHaveCount(1)
  await expect.poll(hasDot).toBe(true)
  await expect(readAll).toBeVisible()
  await pause(context)

  // Opening it again is not reading it, also while nobody knows yet that the picture is new.
  const progress = async () =>
    (await background(context)).evaluate(async () => {
      const all = Object.entries(await chrome.storage.session.get<Record<string, any>>(null))
      const [, { marks, time }] = all.find(([key]) => key.startsWith('progress:'))!
      return { marks: marks.length, time }
    })
  const before = await progress()
  expect(before.marks).toBe(1)
  await (
    await background(context)
  ).evaluate(() => {
    const world = globalThis as any
    const load = fetch
    const held = new Promise((resolve) => (world.release = resolve))
    world.fetch = async (url: string) => {
      if (url.endsWith('.svg')) await held
      return load(url)
    }
  })
  await page.reload()
  await expect(page.locator('article h1')).toBeVisible()
  await pause(context)
  await pause(context)
  await expect(marked(page)).toHaveCount(0)
  expect(await progress()).toEqual(before)
  await (await background(context)).evaluate(() => (globalThis as any).release())
  await expect(marked(page)).toHaveCount(1)
  await pause(context)
  expect(await progress()).toEqual(before)

  await page.locator('.tree li > a').filter({ hasText: 'b.md' }).click()
  await expect(page.locator('article h1')).toHaveText('B')
  await expect.poll(hasDot).toBe(true)
  await expect(readAll).toBeVisible()

  await readAll.click()
  await expect.poll(hasDot).toBe(false)
  await expect(readAll).toBeHidden()
  await document.click()
  await expect(page.locator('article h1')).toHaveText('A')
  await pause(context)
  await expect(marked(page)).toHaveCount(0)

  // The button of the document takes the last dot away, and the one above the tree with it.
  await save(picture, box(400))
  await expect(readAll).toBeVisible()
  await done(page).click()
  await expect(readAll).toBeHidden()
  expect(await hasDot()).toBe(false)

  // Neither of them stays when the picture is again the one that the reader knows.
  await save(picture, box(500))
  await expect(marked(page)).toHaveCount(1)
  await pause(context)
  await page.reload()
  await expect(marked(page)).toHaveCount(1)
  await save(picture, box(400))
  await expect(marked(page)).toHaveCount(0)
  // The busier the computer, the longer the tree rests between two looks.
  await expect(readAll).toBeHidden({ timeout: 200_000 })
  expect(await hasDot()).toBe(false)
})

test('marks only what is new when another extension has put its own page there', async ({
  page,
  file,
}) => {
  await page.addInitScript(() =>
    addEventListener(
      'DOMContentLoaded',
      // As a second Markblink does, with an empty place for the source.
      () =>
        document.body.replaceChildren(
          ...['article', 'pre'].map((name) => document.createElement(name)),
        ),
      true,
    ),
  )
  // Chrome only takes a text for UTF-8 when not all of it is ASCII.
  const url = await file('a.md', '# 題\n\n一つ目の段落\n\n二つ目の段落\n')
  await page.goto(url)
  await expect(page.locator('article p')).toHaveText(['一つ目の段落', '二つ目の段落'])
  await save(url, '# 題\n\n一つ目の段落\n\n新しい段落\n')
  await expect(page.locator('article p')).toHaveText(['一つ目の段落', '新しい段落'])
  await expect(marked(page)).toHaveText(['新しい段落'])
})

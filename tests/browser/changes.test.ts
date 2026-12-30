import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { BrowserContext, Page } from '@playwright/test'
import { expect, test } from './extension'

const filler = (name: string) => Array.from({ length: 60 }, (_, i) => `${name} ${i}\n\n`).join('')
const save = (url: string, text: string) => writeFile(fileURLToPath(url), text)
const marked = (page: Page) => page.locator('article [data-markblink-new]')
const button = (page: Page) => page.locator('.changes-button')

/** Waits until the page has looked at the file once more, and found it as it was. */
const pause = (context: BrowserContext) =>
  context.serviceWorkers()[0]!.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let looks = 0
        chrome.runtime.onMessage.addListener(function listen({ request }) {
          // The second look starts when the first one is over.
          if (request !== 'modified' || ++looks < 2) return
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
  // Both are on the screen.
  await expect(button(page)).toBeHidden()

  await pause(context)
  // They have been seen, so the next change takes their place.
  await save(url, '# A\n\nOne, changed\n\nTwo, changed\n\nThree\n\nFour\n')
  await expect(marked(page)).toHaveText(['One, changed'])

  await pause(context)
  // There is nothing to mark where something is gone.
  await save(url, '# A\n\nOne, changed\n\nThree\n\nFour\n')
  await expect(page.locator('article p')).toHaveCount(3)
  await expect(marked(page)).toHaveCount(0)

  await page.reload()
  await expect(page.locator('article p')).toHaveCount(3)
  await expect(marked(page)).toHaveCount(0)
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
  // The empty lines change how the list looks, not what it says.
  await save(
    url,
    '- [x] one\n\n- two\n  - inner a\n  - inner new\n\n- three\n\n- four\n\n| h |\n|---|\n| x |\n| z |\n',
  )
  await expect(marked(page)).toHaveText(['four'])

  await pause(context)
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
  await expect(button(page)).toContainText('2')
  await expect(button(page)).toContainText('↓')
  expect(Math.abs((await place()) - before)).toBeLessThan(5)

  await button(page).click()
  await expect(page.getByText('Last, new')).toBeInViewport()
  await expect(button(page)).toContainText('1')
  await expect(button(page)).toContainText('↑')

  await button(page).click()
  await expect(page.getByText('First, new')).toBeInViewport()
  await expect(button(page)).toBeHidden()
  await expect(marked(page)).toHaveCount(2)
})

test('keeps the marks that were not seen when the file changes again', async ({
  page,
  context,
  file,
}) => {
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
  await expect(button(page)).toContainText('3')

  await pause(context)
  // What is gone again is not left to see.
  await save(url, text('First', 'a', 'b', 'Last'))
  await expect(marked(page)).toHaveText(['a', 'b', 'Last'])
  await expect(button(page)).toContainText('3')
})

test('reaches a change far down in a long document', async ({ page, file }) => {
  const text = (line: string) =>
    `# A\n\n${filler('A').repeat(8)}${line}\n\n${filler('B').repeat(8)}`
  const url = await file('a.md', text('Old'))
  await page.goto(url)
  await expect(page.locator('article.long')).toBeVisible()
  await save(url, text('New'))
  await expect(button(page)).toContainText('1')
  await button(page).click()
  await expect(page.getByText('New', { exact: true })).toBeInViewport()
  await expect(button(page)).toBeHidden()
})

test('leaves the marks out of the source, of print and of saved files', async ({ page, file }) => {
  const text = (line: string) => `# A\n\nOne\n\n${filler('Text')}${line}\n`
  const url = await file('a.md', text('Old'))
  await page.goto(url)
  await expect(page.locator('article h1')).toBeVisible()
  await save(url, text('New').replace('One', 'One, new'))
  await expect(marked(page)).toHaveCount(2)
  await expect(button(page)).toBeVisible()

  await page.keyboard.press('Alt+Shift+U')
  await expect(button(page)).toBeHidden()
  await page.keyboard.press('Alt+Shift+U')
  await expect(button(page)).toBeVisible()

  await page.emulateMedia({ media: 'print' })
  await expect(button(page)).toBeHidden()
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

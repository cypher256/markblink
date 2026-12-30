import { readFile } from 'node:fs/promises'
import { expect, test } from './extension'

test('shows a file, and follows the theme while it is open', async ({ page, file }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto(await file('Read me.MD', '# Hello\n\nText with `code`.\n'))
  await expect(page.locator('article h1')).toHaveText('Hello')
  await expect(page).toHaveTitle('Hello')
  await expect(page.locator('html')).toBeVisible()
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(255, 255, 255)')

  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(20, 23, 28)')
  await expect(page.locator('article code')).toHaveCSS('background-color', 'rgb(31, 36, 43)')
})

test('reads a long file that has its first non-ASCII character at the end', async ({
  page,
  file,
}) => {
  const text = 'Plain ASCII text only.\n'.repeat(140_000) + '\n最後の行 — end\n'
  await page.goto(await file('long.md', text))
  await expect(page.locator('article p').last()).toHaveText('最後の行 — end')
})

test('leaves the encoding to Chrome when a file is not UTF-8', async ({ page, file }) => {
  const shiftJis = Buffer.from('23208c8e93fa0a0a93fa967b8cea82cc95b68fcd82c582b781420a', 'hex')
  await page.goto(await file('sjis.md', shiftJis))
  await expect(page.locator('article p')).toHaveText('日本語の文章です。')
})

test('leaves other files alone', async ({ page, file }) => {
  for (const [name, content] of [
    ['notes.txt', '# Notes'],
    ['data.json', '{}'],
    ['page.html', '<h1>Page</h1>'],
  ] as const) {
    const url = await file(name, content)
    await page.goto(url)
    await page.waitForTimeout(300)
    await expect(page.locator('html')).toBeVisible()
    await expect(page.locator('article')).toHaveCount(0)
  }
})

test('goes to the heading in the address, and to headings linked in the text', async ({
  page,
  file,
}) => {
  const filler = 'Text.\n\n'.repeat(200)
  const url = await file(
    'a.md',
    `[go](#title)\n\n${filler}# Title\n\n${filler}# 日本語\n\n${filler}`,
  )
  await page.goto(`${url}#日本語`)
  await expect(page.locator('h1', { hasText: '日本語' })).toBeInViewport()

  await page.evaluate(() => scrollTo(0, 0))
  await page.getByRole('link', { name: 'go', exact: true }).click()
  await expect(page.locator('h1', { hasText: 'Title' })).toBeInViewport()
})

test('returns to the same place with the back button', async ({ page, file }) => {
  const next = await file('next.md', '# Next\n')
  const filler = 'Text.\n\n'.repeat(300)
  await page.goto(await file('first.md', `${filler}[next](next.md)\n\n${filler}`))
  await page.getByRole('link', { name: 'next', exact: true }).click()
  await expect(page).toHaveURL(next)
  await expect(page.locator('h1')).toHaveText('Next')
  await page.goBack()
  await expect(page.getByRole('link', { name: 'next', exact: true })).toBeInViewport()
})

test('opens a document again at its place after an update', async ({ page, settings, file }) => {
  const text = (line: string) => `# A\n\n${line}\n\n${'Text.\n\n'.repeat(200)}`
  await page.bringToFront()
  await page.goto(await file('a.md', text('Before')))
  await expect(page.locator('article p').first()).toHaveText('Before')
  // The page starts to remember its place a moment after the text is there.
  await expect
    .poll(() =>
      page.evaluate(() => {
        scrollTo({ top: scrollY === 3000 ? 3001 : 3000, behavior: 'instant' })
        return history.state?.markblinkPlace
      }),
    )
    .toBeTruthy()

  const loaded = page.waitForEvent('load')
  await settings.reload()
  await loaded
  await expect.poll(() => page.evaluate(() => Math.abs(scrollY - 3000) < 5)).toBe(true)
  // It follows the file again.
  await file('a.md', text('After'))
  await expect(page.locator('article p').first()).toHaveText('After')
})

test('shows pictures that come after the text, and new ones under the same name', async ({
  page,
  file,
}) => {
  const box = (width: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="90"><rect width="9" height="9"/></svg>`
  const url = await file(
    'a.md',
    '![one](late%20one.svg)\n\n<picture><source media="print" srcset="https://example.com/x.svg"><source srcset="big.svg 9x,two.svg 1x"><img src="three.svg"></picture>\n',
  )
  await file('two.svg', box(210))
  await page.goto(url)
  const width = (index: number) =>
    page
      .locator('article img')
      .nth(index)
      .evaluate((image) => (image as HTMLImageElement).naturalWidth)
  await expect.poll(() => width(1)).toBe(210)
  expect(await width(0)).toBe(0)

  await file('late one.svg', box(200))
  await expect.poll(() => width(0)).toBe(200)
  // It can be looked at closely, like one that was there from the beginning.
  await expect(page.locator('.image-button')).toHaveCount(2)

  await file('late one.svg', box(300))
  await file('two.svg', box(310))
  await expect.poll(() => width(0)).toBe(300)
  await expect.poll(() => width(1)).toBe(310)
  // Only the address of the file that has changed is another one now.
  const sources = page.locator('article picture source')
  await expect(sources.first()).toHaveAttribute('srcset', 'https://example.com/x.svg')
  await expect(sources.last()).toHaveAttribute('srcset', /^big\.svg 9x,two\.svg\?\d+ 1x$/)
  await expect(page.locator('article picture img')).toHaveAttribute('src', 'three.svg')

  // A file that works alone has the new picture in it.
  const saving = page.waitForEvent('download')
  await page.keyboard.press('Alt+Shift+H')
  const saved = await readFile(await (await saving).path(), 'utf8')
  const [, picture] = saved.match(/<img src="data:image\/svg\+xml;base64,([^"]+)"/)!
  expect(Buffer.from(picture!, 'base64').toString()).toBe(box(300))
})

test('chooses the picture for the theme, also when it can be looked at closely', async ({
  page,
  file,
}) => {
  const box = (width: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="90"><rect width="9" height="9"/></svg>`
  await file('light.svg', box(200))
  await file('dark.svg', box(300))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto(
    await file(
      'a.md',
      '<picture><source media="(prefers-color-scheme: dark)" srcset="dark.svg"><img src="light.svg"></picture>\n',
    ),
  )
  const width = (selector: string) =>
    page.locator(selector).evaluate((image) => (image as HTMLImageElement).naturalWidth)
  await expect(page.locator('.image-button')).toBeVisible()
  await expect.poll(() => width('article img')).toBe(200)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(() => width('article img')).toBe(300)
  await page.locator('.image-button').click()
  await expect.poll(() => width('dialog.zoom img')).toBe(300)
  await page.keyboard.press('Escape')

  // A file that works alone has the one that was shown.
  const saving = page.waitForEvent('download')
  await page.keyboard.press('Alt+Shift+H')
  const saved = await readFile(await (await saving).path(), 'utf8')
  expect(saved).toContain(Buffer.from(box(300)).toString('base64'))
  expect(saved).not.toContain('<source')
})

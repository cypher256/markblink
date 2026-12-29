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
  await page.getByRole('link', { name: 'go' }).click()
  await expect(page.locator('h1', { hasText: 'Title' })).toBeInViewport()
})

test('returns to the same place with the back button', async ({ page, file }) => {
  const next = await file('next.md', '# Next\n')
  const filler = 'Text.\n\n'.repeat(300)
  await page.goto(await file('first.md', `${filler}[next](next.md)\n\n${filler}`))
  await page.getByRole('link', { name: 'next' }).click()
  await expect(page).toHaveURL(next)
  await expect(page.locator('h1')).toHaveText('Next')
  await page.goBack()
  await expect(page.getByRole('link', { name: 'next' })).toBeInViewport()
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

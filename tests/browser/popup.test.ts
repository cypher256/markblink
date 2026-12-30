import { expect, openPopup, test } from './extension'

test('shows any plain text page as Markdown when asked', async ({
  page,
  context,
  settings,
  site,
}) => {
  const origin = await site({ '/notes.txt': { type: 'text/plain', body: '# Notes\n' } })
  await page.goto(`${origin}/notes.txt`)
  const popup = await openPopup(context, page, settings.id)
  await expect.poll(popup.buttonCount).toBe(2)
  await popup.clickButton(0)
  await expect(page.locator('article h1')).toHaveText('Notes')

  // Only for this once: the site itself is not remembered.
  await page.reload()
  await page.waitForTimeout(300)
  await expect(page.locator('article')).toHaveCount(0)
})

test('shows the page before Chrome asks about the site', async ({
  page,
  context,
  settings,
  site,
}) => {
  const origin = await site({ '/a.md': { type: 'text/plain', body: '# A\n' } })
  await page.goto(`${origin}/a.md`)
  const popup = await openPopup(context, page, settings.id)
  await expect.poll(popup.buttonCount).toBe(2)
  // Nobody answers the question in a test, so this also covers a user who says no.
  await popup.clickButton(1)
  await expect(page.locator('article h1')).toHaveText('A')
  // Chrome is asking. If it had refused to, the buttons would be gone. On some systems the question
  // closes the popup.
  const left = await popup.buttonCount().catch((error: Error) => error.message)
  expect(left === 2 || /No session with given id/.test(String(left)), String(left)).toBe(true)
})

test('offers nothing on a page that is not plain text', async ({
  page,
  context,
  settings,
  site,
}) => {
  const origin = await site({ '/': { type: 'text/html', body: '<h1>Page</h1><pre>code</pre>' } })
  await page.goto(`${origin}/`)
  const popup = await openPopup(context, page, settings.id)
  await expect.poll(popup.text).toBeTruthy()
  expect(await popup.buttonCount()).toBe(0)
})

test('points to the switch when files are not allowed', async ({ context, settings, file }) => {
  await settings.allowFiles(false)
  const page = await context.newPage()
  await page.goto(await file('a.md', '# A\n'))
  const popup = await openPopup(context, page, settings.id)
  await expect.poll(popup.buttonCount).toBe(1)

  const opened = context.waitForEvent('page')
  await popup.clickButton(0)
  // Edge puts its own name there.
  await expect(await opened).toHaveURL(
    new RegExp(`^(chrome|edge)://extensions/\\?id=${settings.id}$`),
  )
})

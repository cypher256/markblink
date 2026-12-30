import { expect, test } from './extension'

test('removes scripts, styles and forms from the document', async ({ page, file }) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.goto(
    await file(
      'unsafe.md',
      `# Safe

<script>document.title = 'script'</script>
<img src="x" onerror="document.title = 'onerror'">
<a href="javascript:document.title='link'">link</a>
<style>body { display: none }</style>
<form action="https://example.invalid"><input name="password"><button>Send</button></form>
<iframe src="https://example.invalid/frame"></iframe>
<input type="checkbox">
<svg onload="document.title = 'svg'"><script>document.title = 'svg script'</script></svg>
<details open ontoggle="document.title = 'toggle'"><summary>More</summary></details>
<video src="x" onerror="document.title = 'video'"></video>
<b tabindex="0" autofocus onfocus="document.title = 'focus'">bold</b>
`,
    ),
  )
  const article = page.locator('article')
  await expect(article.locator('h1')).toBeVisible()
  await expect(article.locator('script, style, form, button, iframe')).toHaveCount(0)
  await expect(article.locator('input')).toHaveCount(1)
  await expect(article.locator('input')).toBeDisabled()
  await expect(article.getByText('link')).not.toHaveAttribute('href')
  await page.waitForTimeout(300)
  await expect(page).toHaveTitle('Safe')
  expect(requests.filter((url) => url.startsWith('http'))).toEqual([])
})

test('keeps simple styles, but none that load files or move text', async ({ page, file, site }) => {
  const origin = await site({})
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  const load = `url(${origin}/x)`
  await page.goto(
    await file(
      'styles.md',
      `<p style="color: rgb(255, 0, 0); background: ${load}; position: fixed; --x: ${load}">Red</p>

<ul style="list-style-image: ${load}"><li style="cursor: ${load}, auto">Item</li></ul>

| a |
|--:|
| b |
`,
    ),
  )
  const red = page.getByText('Red')
  await expect(red).toHaveCSS('color', 'rgb(255, 0, 0)')
  await expect(red).toHaveCSS('position', 'static')
  await expect(page.locator('td')).toHaveCSS('text-align', 'right')
  await page.waitForTimeout(300)
  expect(requests.filter((url) => url.startsWith(origin))).toEqual([])
})

test('folds the settings, and uses their title and language', async ({ page, file }) => {
  await page.goto(await file('a.md', '---\ntitle: From settings\nlang: ja\n---\n\n# Heading\n'))
  await expect(page).toHaveTitle('From settings')
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
  await expect(page.locator('article details pre')).toBeHidden()
  await page.locator('article summary').click()
  await expect(page.locator('article details pre')).toHaveText('title: From settings\nlang: ja')
})

test('keeps the text of a document that starts with a rule', async ({ page, file }) => {
  await page.goto(await file('rule.md', '---\n\nFirst part\n\n---\n\nSecond part\n'))
  await expect(page.locator('article p')).toHaveText(['First part', 'Second part'])
  await expect(page).toHaveTitle('rule.md')
})

test('gives each block its own direction, and code always left to right', async ({
  page,
  file,
}) => {
  await page.goto(
    await file('rtl.md', 'English\n\nنص عربي مع `code()`\n\n- عنصر\n\n```\nشيء = 1\n```\n'),
  )
  await expect(page.locator('article > .part > p').first()).toHaveCSS('direction', 'ltr')
  await expect(page.locator('article > .part > p').last()).toHaveCSS('direction', 'rtl')
  await expect(page.locator('article > .part > ul')).toHaveCSS('direction', 'rtl')
  await expect(page.locator('p code')).toHaveCSS('direction', 'ltr')
  await expect(page.locator('article pre')).toHaveCSS('direction', 'ltr')
})

test('scrolls a wide table instead of the page', async ({ page, file }) => {
  const cells = Array.from({ length: 40 }, (_, i) => `column${i}`)
  const table = [cells, cells.map(() => '-'), cells].map((row) => `|${row.join('|')}|`).join('\n')
  await page.goto(await file('wide.md', table))
  await expect(page.locator('table')).toBeVisible()
  const overflow = () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  expect(await page.evaluate(overflow)).toBe(0)
})

test('works with the keyboard alone', async ({ page, file }) => {
  await page.goto(await file('a.md', '---\na: 1\n---\n\n[link](#end)\n\n## End\n'))
  await expect(page.locator('article')).toBeVisible()
  // The buttons and the sidebar come first.
  const isInArticle = () => page.evaluate(() => !!document.activeElement?.closest('article'))
  for (let i = 0; i < 30 && !(await isInArticle()); i++) await page.keyboard.press('Tab')
  await expect(page.locator('article summary')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('article details')).toHaveAttribute('open')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'link', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#end$/)
})

import { expect, test } from './extension'

test('colors code in the given language, and copies it', async ({ page, context, file }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto(
    await file('a.md', '```js\nconst a = "<b>"\n```\n\n```nonsense\nplain <b>\n```\n'),
  )
  await expect(page.locator('.hljs-keyword')).toHaveText('const')
  await expect(page.locator('code').first()).toHaveText('const a = "<b>"')
  await expect(page.locator('code').last()).toHaveText('plain <b>')
  await page.locator('.copy-button').first().focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.copy-button').first()).toHaveAttribute('data-done')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('const a = "<b>"')
})

test('shows formulas, and keeps prices', async ({ page, file }) => {
  await page.goto(
    await file('a.md', 'It costs $5 or $6. $\\mathbb{R}$\n\n$$\n\\frac{1}{2}\n$$\n\n$\\bad$'),
  )
  await expect(page.locator('.katex')).toHaveCount(3)
  await expect(page.locator('article p').first()).toContainText('It costs $5 or $6.')
  await expect(page.locator('.katex .mathbb')).toHaveCSS('font-family', /KaTeX_AMS/)
  const loaded = () => document.fonts.check('16px KaTeX_AMS')
  await expect.poll(() => page.evaluate(loaded)).toBe(true)
})

test('draws diagrams for both themes, and nothing in them runs', async ({ page, file }) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto(
    await file(
      'a.md',
      `# Diagrams

\`\`\`mermaid
%%{init: {"securityLevel": "loose", "themeCSS": "* { background: url(http://127.0.0.1:9/x) }"}}%%
graph LR
  A["<img src=x onerror='document.title=1'>Start"] --> B[End]
  click A "javascript:document.title=2"
\`\`\`

\`\`\`mermaid
graph LR
  A --> [broken
\`\`\`
`,
    ),
  )
  const light = page.locator('.diagram-light svg')
  const dark = page.locator('.diagram-dark svg')
  await expect(light).toBeVisible()
  await expect(dark).toBeHidden()
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(dark).toBeVisible()
  await expect(light).toBeHidden()

  // The source stays when a diagram cannot be drawn.
  await expect(page.locator('.diagram-error')).toBeVisible()
  await expect(page.locator('code.language-mermaid')).toContainText('[broken')
  await expect(page).toHaveTitle('Diagrams')
  await expect(
    page.locator('.diagram').locator('img, script, [onerror], [href^="javascript"]'),
  ).toHaveCount(0)
  expect(await page.locator('.diagram style').allTextContents()).not.toContain('127.0.0.1')
  expect(requests.filter((url) => url.startsWith('http'))).toEqual([])
})

test('enlarges diagrams and pictures', async ({ page, file }) => {
  const png = await file(
    'wide.svg',
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="red"/></svg>',
  )
  await page.goto(
    await file(
      'a.md',
      `![A red box](${png.split('/').pop()})\n\n\`\`\`mermaid\ngraph LR\nA-->B\n\`\`\``,
    ),
  )
  await page.getByRole('button', { name: 'A red box' }).click()
  const dialog = page.locator('dialog.zoom')
  await expect(dialog.getByRole('img', { name: 'A red box' })).toBeVisible()
  await page.keyboard.press('+')
  await expect(dialog.locator('.zoom-stage')).toHaveCSS('transform', /^matrix\(1\.25/)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)

  const button = page.locator('.diagram .plus-button')
  const drawing = page.locator('.diagram svg').first()
  const [buttonBox, drawingBox] = [await button.boundingBox(), await drawing.boundingBox()]
  expect(buttonBox!.y + buttonBox!.height).toBeLessThanOrEqual(drawingBox!.y + 1)
  await button.click()
  await expect(dialog.locator('svg').first()).toBeVisible()
  await dialog.locator('.close-button').click()
  await expect(dialog).toHaveCount(0)
})

test('links to each heading', async ({ page, file }) => {
  await page.goto(await file('a.md', '# One\n\n## 日本語 の見出し\n'))
  await page.locator('h2 .heading-link').focus()
  await page.keyboard.press('Enter')
  expect(decodeURIComponent(new URL(page.url()).hash)).toBe('#日本語-の見出し')
})

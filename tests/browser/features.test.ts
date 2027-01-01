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

test('draws the kinds of diagrams that few documents use, too', async ({ page, file }) => {
  const blocks = ['graph LR\n  A[Common] --> B', 'kanban\n  Todo\n    [Rare]', 'pie\n  "Last" : 3']
  const text = blocks.map((block) => `\`\`\`mermaid\n${block}\n\`\`\``).join('\n\n')
  await page.goto(await file('a.md', `# A\n\n${text}\n`))
  for (const word of ['Common', 'Rare', 'Last'])
    await expect(page.locator('.diagram-light svg', { hasText: word })).toBeVisible()
  await expect(page.locator('.diagram-error')).toHaveCount(0)
  // The colors of a drawing go by its name.
  const names = await page.locator('.diagram svg[id]').evaluateAll((all) => all.map(({ id }) => id))
  expect(new Set(names).size).toBe(6)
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

test('every theme has its colors, its diagrams, and white paper', async ({ page, file }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(await file('a.md', '# A\n\n```mermaid\ngraph LR\n  A --> B\n```\n'))
  const body = page.locator('body')
  const light = page.locator('.diagram-light svg')
  const dark = page.locator('.diagram-dark svg')
  await expect(dark).toBeVisible()
  await expect(light).toBeAttached()
  await page.keyboard.press('Alt+Shift+L')
  const WHITE = 'rgb(255, 255, 255)'
  const themes = [
    ['light', WHITE, light],
    ['sepia', 'rgb(247, 240, 225)', light],
    ['dark', 'rgb(20, 23, 28)', dark],
    ['dim', 'rgb(40, 45, 53)', dark],
    ['warm', 'rgb(34, 29, 23)', dark],
  ] as const
  const choice = (theme: string) => page.locator(`.look-choice [data-theme='${theme}']`)
  for (const [theme, color, diagram] of themes) {
    await choice(theme).locator('input').check()
    // Whatever the computer prefers.
    for (const colorScheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ media: 'screen', colorScheme })
      await expect(body).toHaveCSS('background-color', color)
      await expect(diagram).toBeVisible()
      await expect(diagram === light ? dark : light).toBeHidden()
      // Each choice shows its own theme, and not the one that is chosen.
      for (const [other, itsColor] of themes)
        await expect(choice(other)).toHaveCSS('background-color', itsColor)
      await expect(choice('auto')).toHaveCSS(
        'background-color',
        colorScheme === 'dark' ? 'rgb(20, 23, 28)' : WHITE,
      )
      await page.emulateMedia({ media: 'print', colorScheme })
      await expect(body).toHaveCSS('background-color', WHITE)
      await expect(light).toBeVisible()
      await expect(dark).toBeHidden()
    }
    await page.emulateMedia({ media: 'screen' })
  }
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

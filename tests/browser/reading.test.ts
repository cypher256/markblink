import { rename, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { expect, test } from './extension'

test.use({ viewport: { width: 1300, height: 800 } })

const text = (name: string) => `## ${name}\n\n${`Text of ${name}.\n\n`.repeat(40)}`

test('shows the contents, and marks the current heading', async ({ page, file }) => {
  await page.goto(await file('a.md', `# Title\n\n${['One', 'Two', 'Three'].map(text).join('')}`))
  const outline = page.locator('.outline')
  await expect(outline.getByRole('link')).toHaveText(['Title', 'One', 'Two', 'Three'])
  await expect(outline.locator('[aria-current]')).toHaveText('Title')
  await outline.getByRole('link', { name: 'Three' }).click()
  await expect(page.locator('h2', { hasText: 'Three' })).toBeInViewport()
  await expect(outline.locator('[aria-current]')).toHaveText('Three')
})

test('remembers whether the sidebar is open', async ({ page, file }) => {
  const url = await file('a.md', '# A\n')
  await page.goto(url)
  await expect(page.locator('.sidebar')).toBeVisible()
  await page.keyboard.press('Alt+Shift+S')
  await expect(page.locator('.sidebar')).toBeHidden()
  await page.goto(url)
  await expect(page.locator('article')).toBeVisible()
  await expect(page.locator('.sidebar')).toBeHidden()
})

test('never leaves the sidebar over the text when the window changes', async ({ page, file }) => {
  await page.goto(await file('a.md', `# A\n\n${text('One')}`))
  const sidebar = page.locator('.sidebar')
  const heading = page.locator('h1')
  await page.setViewportSize({ width: 900, height: 800 })
  await expect(sidebar).toBeVisible()
  const [bar, first] = [await sidebar.boundingBox(), await heading.boundingBox()]
  expect(first!.x).toBeGreaterThanOrEqual(bar!.x + bar!.width)

  await page.setViewportSize({ width: 700, height: 800 })
  await expect(sidebar).toBeHidden()
  await page.setViewportSize({ width: 1300, height: 800 })
  await expect(sidebar).toBeVisible()

  await page.keyboard.press('Alt+Shift+S')
  await page.setViewportSize({ width: 700, height: 800 })
  // The page hears of the new width with the next frame.
  await page.waitForFunction(() => innerWidth === 700)
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))))
  await page.keyboard.press('Alt+Shift+S')
  await expect(sidebar).toBeVisible()
  await page.setViewportSize({ width: 1300, height: 800 })
  await expect(sidebar).toBeHidden()
})

test('leaves more room beside the text in a larger window', async ({ page, file }) => {
  await page.goto(await file('a.md', `# A\n\n${text('One').repeat(20)}`))
  const paragraph = page.locator('article p').first()
  const beside = async (from: number) => (await paragraph.boundingBox())!.x - from
  // Beside the sidebar, which is 320 pixels wide.
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect.poll(() => beside(320)).toBe(64)
  await page.setViewportSize({ width: 600, height: 800 })
  await expect.poll(() => beside(0)).toBe(32)
})

test('changes the look at once, shows the one before, and keeps it', async ({ page, file }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  const url = await file('a.md', '# A\n\nText\n')
  await page.goto(url)
  const body = page.locator('body')
  await expect(page.locator('article')).toBeVisible()
  await page.keyboard.press('Alt+Shift+L')
  await page.locator(".look-choice [data-theme='dark'] input").check()
  await expect(body).toHaveCSS('background-color', 'rgb(20, 23, 28)')
  await page.locator('.look-slider input').first().fill('1000')
  await expect(page.locator('html')).toHaveCSS('--content-width', '1000px')
  await expect(page.locator('.look-slider output').first()).toHaveText('1000px')

  const before = page.locator('.look-footer button').first()
  await before.click()
  await expect(body).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(page.locator('html')).toHaveCSS('--content-width', '1012px')
  await before.click()
  await expect(page.locator('html')).toHaveCSS('--content-width', '1000px')

  await page.goto(url)
  await expect(body).toHaveCSS('background-color', 'rgb(20, 23, 28)')
  await expect(page.locator('html')).toHaveCSS('--content-width', '1000px')
})

test('shows the source and comes back', async ({ page, file }) => {
  await page.goto(await file('a.md', '# A **b**\n'))
  await expect(page.locator('article')).toBeVisible()
  await page.keyboard.press('Alt+Shift+U')
  await expect(page.locator('pre.source')).toHaveText('# A **b**')
  await expect(page.locator('article')).toBeHidden()
  await page.keyboard.press('Alt+Shift+U')
  await expect(page.locator('article')).toBeVisible()
})

test('numbers and colors the source, and copies only the text', async ({ page, file }) => {
  const lines = Array.from({ length: 2000 }, (_, i) =>
    i % 50 === 0 ? `# Title ${i}` : `Line ${i}`,
  )
  lines.splice(1, 4, '', '```js', '# not a title', '```')
  await page.goto(await file('a.md', lines.join('\n')))
  await expect(page.locator('article')).toBeVisible()
  await page.keyboard.press('Alt+Shift+U')
  const source = page.locator('pre.source')
  await expect(source.locator('.line').nth(2)).toHaveText('```js')
  await expect(source.locator('.md-title').first()).toHaveText('# Title 0')
  await expect(source.locator('.md-title', { hasText: 'not a title' })).toHaveCount(0)
  // Parts far away wait for their colors, but all of the text is there.
  expect(await source.locator('.line').count()).toBeLessThan(1000)
  expect(await source.evaluate((element) => element.textContent)).toBe(lines.join('\n'))
  const copied = await source
    .locator('.lines')
    .first()
    .evaluate((element) => {
      getSelection()!.selectAllChildren(element)
      return getSelection()!.toString()
    })
  expect(copied.trimEnd()).toBe(lines.slice(0, 100).join('\n'))
  await page.keyboard.press('End')
  await expect(source.locator('.line').last()).toBeInViewport()
  // The text does not end with a line break, so neither does the copy.
  const end = await source
    .locator('.lines')
    .last()
    .evaluate((element) => {
      getSelection()!.selectAllChildren(element)
      return getSelection()!.toString()
    })
  expect(end).toBe(lines.slice(-100).join('\n'))
})

test('hides the buttons while reading on', async ({ page, file }) => {
  await page.goto(await file('a.md', text('One').repeat(4)))
  const toolbar = page.locator('.toolbar')
  await expect(page.locator('article')).toBeVisible()
  await page.mouse.move(600, 500)
  await page.mouse.wheel(0, 600)
  await expect(toolbar.locator('> div').last()).toHaveCSS('opacity', '0')
  await expect(toolbar.locator('> div').first()).toHaveCSS('opacity', '1')
  // What is behind them belongs to the text again.
  const isText = () => !document.elementFromPoint(900, 20)?.closest('.toolbar')
  expect(await page.evaluate(isText)).toBe(true)
  await page.mouse.wheel(0, -200)
  await expect(toolbar.locator('> div').last()).toHaveCSS('opacity', '1')
})

test('follows changes of the file and stays in place', async ({ page, file }) => {
  const url = await file('a.md', `# A\n\n${text('One')}${text('Two')}`)
  const path = fileURLToPath(url)
  await page.goto(url)
  const heading = page.locator('h2', { hasText: 'Two' })
  await heading.evaluate((element) => element.scrollIntoView())
  await page.evaluate(() => ((document.querySelector('#two') as any).kept = true))
  const place = () => heading.evaluate((element) => Math.round(element.getBoundingClientRect().top))
  const before = await place()

  await writeFile(path, `# A\n\nNew first paragraph.\n\n${text('One')}${text('Two')}End.\n`)
  await expect(page.getByText('New first paragraph.')).toBeAttached()
  await expect(page.getByText('End.')).toBeAttached()
  expect(Math.abs((await place()) - before)).toBeLessThan(5)
  expect(await page.evaluate(() => (document.querySelector('#two') as any).kept)).toBe(true)

  // Many editors write a new file and put it in the place of the old one.
  await writeFile(`${path}.new`, '# Replaced\n')
  // Windows refuses it while Chrome reads the file, and editors try again, too.
  await expect(() => rename(`${path}.new`, path)).toPass()
  await expect(page.locator('h1')).toContainText('Replaced')
  await expect(page).toHaveTitle('Replaced')
})

test('keeps the order of a document that grows', async ({ page, file }) => {
  const lines = Array.from({ length: 400 }, (_, i) => `Line ${i}`)
  const url = await file('a.md', lines.join('\n\n'))
  await page.goto(url)
  await expect(page.locator('.part > p')).toHaveCount(400)
  lines.splice(60, 10, ...Array.from({ length: 150 }, (_, i) => `New ${i}`))
  await writeFile(fileURLToPath(url), lines.join('\n\n'))
  await expect(page.locator('.part > p')).toHaveCount(540)
  await expect(page.locator('.part > p')).toHaveText(lines)
  const sizes = await page.locator('.part').evaluateAll((all) => all.map((x) => x.children.length))
  expect(Math.max(...sizes)).toBeLessThanOrEqual(100)
})

test('does not take Windows line ends for a change', async ({ page, file }) => {
  await page.goto(await file('a.md', '# A\r\n\r\nOne\r\ntwo\r\n'))
  await expect(page.locator('h1')).toBeVisible()
  await page.evaluate(() => {
    ;(globalThis as any).changes = 0
    new MutationObserver((records) => ((globalThis as any).changes += records.length)).observe(
      document.querySelector('article')!,
      { childList: true },
    )
  })
  await page.waitForTimeout(1500)
  expect(await page.evaluate(() => (globalThis as any).changes)).toBe(0)
})

test('uses the reader’s own CSS at once, over the look of the viewer', async ({ page, file }) => {
  const url = await file('a.md', '# A\n')
  await page.goto(url)
  const heading = page.locator('article h1')
  await expect(heading).toBeVisible()
  await page.keyboard.press('Alt+Shift+L')
  await page.locator('.look-css summary').click()
  await page.locator('.look-css textarea').fill('h1 { color: rgb(1, 2, 3); font-size: 50px }')
  await expect(heading).toHaveCSS('color', 'rgb(1, 2, 3)')
  await expect(heading).toHaveCSS('font-size', '50px')
  await page.locator('.look-footer button').first().click()
  await expect(heading).not.toHaveCSS('color', 'rgb(1, 2, 3)')
  await page.goto(url)
  await expect(heading).toHaveCSS('color', 'rgb(1, 2, 3)')
})

test('keeps a change even when the reader leaves right after it', async ({ page, file }) => {
  const url = await file('a.md', '# A\n')
  await page.goto(url)
  await expect(page.locator('article')).toBeVisible()
  await page.keyboard.press('Alt+Shift+L')
  await page.locator('.look-panel input[name=markblink-font]').last().check()
  await page.goto(await file('b.md', '# B\n'))
  await expect(page.locator('html')).toHaveAttribute('data-font', 'mono')
})

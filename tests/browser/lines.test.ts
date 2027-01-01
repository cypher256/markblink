import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { expect, test } from './extension'

const LINE = 'data-markblink-line'
/** What each number stands beside. */
const numbered = (page: Page) =>
  page
    .locator(`article [${LINE}]`)
    .evaluateAll(
      (all, name) =>
        all.map((one) => `${one.getAttribute(name)} ${one.textContent.trim().split('\n', 1)[0]}`),
      LINE,
    )

const text = `---
title: Settings
---
# Title

One paragraph
on two lines.

- first
- second
  - inner

  more of second

| h | i |
|---|---|
| x | 1 |

\`\`\`js
const a = 1


\`\`\`

> [!NOTE]
> An alert.

<div>

HTML

</div>

$$
x
$$

    indented

Last[^1].

[^1]: A footnote.
`

test('tells beside the text on which line of the file it is', async ({ page, file }) => {
  const url = await file('a.md', text)
  await page.goto(url)
  await expect(page.locator('.katex')).toBeVisible()
  const before = await numbered(page)
  expect(before.map((line) => line.replace(/^(\d+) x.*$/, '$1 x'))).toEqual([
    '4 Title',
    '6 One paragraph',
    '9 first',
    '10 second',
    '11 inner',
    '13 more of second',
    '15 h',
    '17 x',
    '20\n21\n22 const a = 1',
    expect.stringMatching(/^25 /),
    '26 An alert.',
    '28 HTML',
    '30 HTML',
    '34 x',
    '38 indented',
    '40 Last[1].',
    '42 A footnote. ↩︎',
  ])

  // New lines move all that is below them, but nothing there is marked as changed.
  await writeFile(fileURLToPath(url), text.replace('One paragraph', 'New.\n\nOne paragraph'))
  await expect(page.locator('article p').first()).toHaveText('New.')
  await expect(page.locator('[data-markblink-new]')).toHaveText(['New.'])
  const after = (await numbered(page)).filter((line) => line !== '6 New.')
  const moved = (line: string) =>
    line.replace(/^[\d\n]+/, (lines) => lines.replace(/\d+/g, (n) => String(Number(n) + 2)))
  expect(after).toEqual(before.map((line, i) => (i === 0 ? line : moved(line))))
})

test('numbers show only on request, and stay out of what is copied, printed and saved', async ({
  page,
  file,
}) => {
  await page.goto(await file('a.md', '# A\n\nText\n'))
  const paragraph = page.locator('article p')
  const number = () => paragraph.evaluate((one) => getComputedStyle(one, '::before').content)
  await expect(paragraph).toHaveAttribute(LINE, '3')
  expect(await number()).toBe('none')

  await page.keyboard.press('Alt+Shift+L')
  const choices = page.locator('.look-panel input[name=markblink-lines]')
  await expect(choices.first()).toBeChecked()
  await choices.last().check()
  expect(await number()).toBe('"3"')
  // The choice is for all documents.
  await page.keyboard.press('Alt+Shift+L')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-lines', 'show')
  await expect(paragraph).toBeVisible()
  expect(await number()).toBe('"3"')
  expect(
    await paragraph.evaluate((one) => {
      getSelection()!.selectAllChildren(one)
      return String(getSelection())
    }),
  ).toBe('Text')
  await page.emulateMedia({ media: 'print' })
  expect(await number()).toBe('none')
  await page.emulateMedia({ media: 'screen' })

  const saving = page.waitForEvent('download')
  await page.keyboard.press('Alt+Shift+H')
  const saved = await readFile(await (await saving).path(), 'utf8')
  expect(saved).toContain('Text')
  expect(saved).not.toMatch(/data-markblink-line=/)
})

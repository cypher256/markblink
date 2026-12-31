import { mkdir, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { background, expect, test as base } from './extension'

const FILES = {
  '.git/HEAD': '',
  'docs/guide.md': '# Guide\n\n[Plan](../plan.md)\n',
  'plan.md': `# Plan\n\n${'Text.\n\n'.repeat(200)}Read the [first guide](docs/guide.md) now.\n\n${'More.\n\n'.repeat(200)}`,
  'other.md': '# Other\n\nThe word guide.md is no link.\n',
}
const test = base.extend<{ at: (path: string) => URL }>({
  at: async ({ file }, use) => {
    const root = new URL('.', await file('top.md', '# Top\n'))
    for (const [name, content] of Object.entries(FILES)) {
      const path = fileURLToPath(new URL(name, root))
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, content)
    }
    await use((path) => new URL(path, root))
  },
})
test.use({ viewport: { width: 1300, height: 800 } })

const box = (page: Page) => page.locator('.backlinks')
const documents = (page: Page) => box(page).locator('.files > li > a')

test('lists the documents that link to this one, and opens the place', async ({ page, at }) => {
  await page.goto(at('docs/guide.md').href)
  await box(page).locator('summary').click()
  await expect(documents(page)).toHaveText(['plan.md'])
  const hit = box(page).locator('.hits a')
  await expect(hit).toHaveText('Read the first guide now.')
  await expect(hit.locator('mark')).toHaveText('first guide')
  await hit.click()
  await expect(page.locator('h1')).toHaveText('Plan')
  await expect(page.getByRole('link', { name: 'first guide' })).toBeInViewport()

  // It stays open for the next document, and follows the files when the reader comes back.
  await expect(documents(page)).toHaveText(['guide.md'])
  await writeFile(fileURLToPath(at('other.md')), '[a](plan.md)\n')
  // Windows refuses it while the file is read.
  await expect(() => rm(fileURLToPath(at('docs/guide.md')), { force: true })).toPass()
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(documents(page)).toHaveText(['other.md'])
  await page.goto(at('top.md').href)
  await expect(box(page).getByRole('status')).toHaveText(/Nothing found|見つかりませんでした/)
  await expect(documents(page)).toHaveCount(0)
})

test('looks once more when it is asked while it reads', async ({ page, context, at }) => {
  await page.goto(at('plan.md').href)
  await expect(box(page)).toBeVisible()
  const worker = await background(context)
  await worker.evaluate(() => {
    const read = fetch
    const seen = { asks: 0, isRead: false, answer: () => {} }
    const answered = new Promise<void>((resolve) => (seen.answer = resolve))
    globalThis.fetch = async (...input) => {
      const url = String(input[0])
      if (url.endsWith('/docs/')) await answered
      const response = await read(...input)
      if (url.endsWith('/other.md')) seen.isRead = true
      return response
    }
    chrome.runtime.onConnect.addListener((port) =>
      port.onMessage.addListener(() => void seen.asks++),
    )
    Object.assign(globalThis, { seen })
  })
  const seen = () => worker.evaluate(() => ({ ...(globalThis as any).seen }))
  await box(page).locator('summary').click()
  await expect.poll(async () => (await seen()).isRead).toBe(true)
  await writeFile(fileURLToPath(at('other.md')), '[a](plan.md)\n')
  const { asks } = await seen()
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(async () => (await seen()).asks).toBeGreaterThan(asks)
  await worker.evaluate(() => (globalThis as any).seen.answer())
  await expect(documents(page)).toHaveText(['guide.md', 'other.md'])
})

test('reads nothing before the reader asks for the list', async ({ page, context, at }) => {
  const worker = await background(context)
  await worker.evaluate(() => {
    const read: string[] = []
    const { fetch } = globalThis
    globalThis.fetch = (input, init) => {
      read.push(String(input))
      return fetch(input, init)
    }
    Object.assign(globalThis, { read })
  })
  const others = () =>
    worker.evaluate(() =>
      (globalThis as unknown as { read: string[] }).read.filter((url) => /plan|other/.test(url)),
    )
  await page.goto(at('docs/guide.md').href)
  await expect(box(page)).toBeVisible()
  await expect(box(page)).not.toHaveAttribute('open')
  expect(await others()).toEqual([])
  await box(page).locator('summary').click()
  await expect(documents(page)).toHaveText(['plan.md'])
  expect((await others()).length).toBeGreaterThan(1)

  // Closed again, it does not even look whether something has changed.
  await box(page).locator('summary').click()
  await expect(box(page)).not.toHaveAttribute('open')
  await writeFile(fileURLToPath(at('other.md')), '[a](docs/guide.md)\n')
  const before = await others()
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForTimeout(500)
  expect(await others()).toEqual(before)
  await box(page).locator('summary').click()
  await expect(documents(page)).toHaveText(['other.md', 'plan.md'])
})

test('shows what other documents say as text only', async ({ page, at }) => {
  await writeFile(
    fileURLToPath(at('other.md')),
    '<img src=x onerror="globalThis.bad=1"> [a <b>b</b> javascript:alert(1)](docs/guide.md "<i>")\n',
  )
  await page.goto(at('docs/guide.md').href)
  await box(page).locator('summary').click()
  await expect(documents(page)).toHaveText(['other.md', 'plan.md'])
  await expect(box(page).locator('img, b, i, script')).toHaveCount(0)
  for (const link of await box(page).locator('a').all())
    expect(await link.getAttribute('href')).toMatch(/^file:.*\.md$/)
  expect(await page.evaluate(() => 'bad' in globalThis)).toBe(false)
})

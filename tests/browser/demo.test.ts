import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { promisify } from 'node:util'
import { chromium, expect, test } from '@playwright/test'

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
}

test.describe.configure({ mode: 'serial' })

let server: Server
let address: string

test.beforeAll(async () => {
  await promisify(execFile)(process.execPath, ['scripts/demo.mjs'])
  server = createServer(async ({ url }, response) => {
    const { pathname } = new URL(url!, 'http://localhost')
    const name = pathname === '/' ? 'index.html' : pathname.slice(1)
    try {
      const content = await readFile(join('site', name))
      response.setHeader('content-type', TYPES[extname(name)] ?? 'text/plain')
      response.end(content)
    } catch {
      response.writeHead(404).end()
    }
  })
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve))
  address = `http://localhost:${(server.address() as AddressInfo).port}/`
})

test.afterAll(() => server.close())

for (const [locale, width] of [
  ['en-US', 1280],
  ['ja-JP', 390],
] as const)
  test(`the demo marks what the AI changes, in ${locale}`, async () => {
    const browser = await chromium.launch({
      executablePath: process.env.MARKBLINK_CHROME || undefined,
    })
    const page = await browser.newPage({ locale, viewport: { width, height: 800 } })
    const mistakes: string[] = []
    const asked: string[] = []
    page.on('pageerror', ({ message }) => mistakes.push(message))
    page.on('request', (request) => asked.push(request.url()))
    await page.goto(address)
    await expect(page.locator('html')).toHaveAttribute('lang', locale.slice(0, 2))

    const document = page.frameLocator('iframe')
    const marks = document.locator('article [data-markblink-new]')
    await expect(document.locator('article h1')).toBeVisible()
    await expect(marks).toHaveCount(0)
    const send = page.locator('.send')
    for (const count of [2, 4, 5]) {
      await send.click()
      await expect(marks).toHaveCount(count)
      await expect(send).toBeEnabled()
    }
    // A narrow page has no room for two versions side by side.
    await document.locator(width > 1000 ? '.compare-button' : '.inline-button').click()
    await expect(document.locator('.compare')).toBeVisible()

    // From the start again.
    await send.click()
    await expect(marks).toHaveCount(0)
    expect(mistakes).toEqual([])
    // Nothing comes from another place, or goes there.
    expect(asked.filter((url) => !url.startsWith(address) && !url.startsWith('data:'))).toEqual([])
    await browser.close()
  })

import { background, expect, test } from './extension'

test.use({ siteAccess: true })

const pages = {
  '/readme.md': {
    type: 'text/plain; charset=utf-8',
    body: '# Raw file\n\n| a |\n|---|\n| b |\n\n```dot\ndigraph { a }\n```\n',
    // The headers of raw files on GitHub.
    headers: {
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'x-content-type-options': 'nosniff',
    },
  },
  '/api/readme': { type: 'text/markdown', body: '# From an API\n\n[[name]]\n' },
  '/notes.txt': { type: 'text/plain', body: '# Plain text\n' },
  '/page.md': { type: 'text/html', body: '<h1>Already a page</h1>' },
}

test('shows Markdown only on the sites the user allows', async ({
  page,
  context,
  site,
  settings,
}) => {
  const origin = await site(pages)
  await settings.holdBackSites()
  const worker = await background(context)
  const scripts = () =>
    worker.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).length)
  const visit = async (path: string) => {
    await page.goto(origin + path)
    await page.waitForTimeout(300)
    await expect(page.locator('html')).toBeVisible()
  }

  await visit('/readme.md')
  await expect(page.locator('article')).toHaveCount(0)

  await settings.allowSite(origin)
  await expect.poll(scripts).toBe(1)
  await visit('/readme.md')
  await expect(page.locator('article h1')).toHaveText('Raw file')
  await expect(page.locator('td')).toHaveCSS('border-top-style', 'solid')
  // This site lets nothing draw it.
  await expect(page.locator('code.language-dot')).toBeVisible()
  await expect(page.locator('.diagram-error')).toHaveCount(0)
  await visit('/api/readme')
  await expect(page.locator('article h1')).toHaveText('From an API')
  await visit('/notes.txt')
  await expect(page.locator('article')).toHaveCount(0)
  await visit('/page.md')
  await expect(page.locator('article')).toHaveCount(0)

  await settings.removeSite(origin)
  await expect.poll(scripts).toBe(0)
  await visit('/readme.md')
  await expect(page.locator('article')).toHaveCount(0)
})

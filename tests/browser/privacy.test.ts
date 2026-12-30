import { expect, test } from './extension'

test('sends nothing, whatever the document contains', async ({ page, context, file }) => {
  const requests: string[] = []
  context.on('request', (request) => requests.push(request.url()))
  await page.goto(
    await file(
      'a.md',
      '---\ntitle: Secret\n---\n\n# Secret\n\n$x$ :smile:\n\n```js\nconst a = 1\n```\n\n```mermaid\ngraph LR\nA-->B\n```\n\n[link](https://example.invalid/)\n',
    ),
  )
  await expect(page.locator('.diagram')).toBeVisible()
  await expect(page.locator('.katex')).toBeVisible()
  // The store opens only when the reader presses the name, and never learns where from.
  await expect(page.locator('.brand a')).toHaveAttribute('rel', 'noreferrer')
  await page.keyboard.press('Alt+Shift+L')
  await page.locator('.look-slider input').first().fill('1000')
  await page.locator('.look-share button').first().click()
  await page.locator('.sidebar-tabs button').nth(1).click()
  await page.locator('.tree').getByRole('searchbox').fill('a')
  await expect(page.locator('.tree li > a').first()).toBeVisible()
  await page.keyboard.press('Alt+Shift+U')
  await expect(page.locator('.source .line').first()).toBeVisible()
  await page.waitForTimeout(500)
  expect(
    requests.filter((url) => !/^(?:file|chrome-extension|chrome|data|blob):/.test(url)),
  ).toEqual([])
})

test('Chrome itself stops the background from reaching the web', async ({
  context,
  settings,
  site,
}) => {
  const origin = await site({ '/': { type: 'text/plain', body: 'reached' } })
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  const answers = await worker.evaluate(async (url) => {
    const ask = (target: string) =>
      fetch(target).then(
        ({ status }) => status,
        () => 'refused',
      )
    return [await ask(url), await ask(chrome.runtime.getURL('popup.html'))]
  }, origin)
  expect(answers).toEqual(['refused', 200])
  expect(settings.id).toBeTruthy()
})

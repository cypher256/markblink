import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { expect, hear, test as base } from './extension'

const START = `# Start

[[Plan]], [[plan#Second Part|the second part]], [[deep/Café]], [[Plan#^block]] and [[#Far away]].

- [[Nowhere]] and [[1]]
- [[<img src=x onerror="document.title='bad'">]] and [[Plan|<b>bold</b>]]
- [[javascript:alert(1)]] and [[constructor]]

| A |
| - |
| [[Plan\\|a plan]] |

\`[[Plan]]\` ![[Plan]]

${'Text.\n\n'.repeat(200)}## Far away
`
const FILES = {
  '.obsidian/app.json': '{}',
  'notes/start.md': START,
  'other/Plan.md': '# Plan\n\nBack to [[start|the start]].\n\n## Second part\n',
  'other/more/Plan.md': '# Another plan\n',
  'other/deep/Café.md': '# Café\n',
  'plain.md': '# Plain\n\n[Plan](other/Plan.md)\n',
}
const test = base.extend<{ at: (path: string) => URL }>({
  at: async ({ file }, use) => {
    const root = new URL('.', await file('beside.txt', ''))
    for (const [name, content] of Object.entries(FILES)) {
      const path = fileURLToPath(new URL(`vault/${name}`, root))
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, content)
    }
    await use((path) => new URL(`vault/${path}`, root))
  },
})
test.use({ viewport: { width: 1300, height: 800 } })

const links = (page: Page) => page.locator('article a:not(.heading-link)')

test('turns names into links to documents that are there', async ({ page, at }) => {
  await page.goto(at('notes/start.md').href)
  await expect(links(page)).toHaveText([
    'Plan',
    'the second part',
    'deep/Café',
    'Plan > ^block',
    'Far away',
    '<b>bold</b>',
    'a plan',
  ])
  const plan = at('other/Plan.md').href
  const addresses = await links(page).evaluateAll((all) =>
    all.map((link) => (link as HTMLAnchorElement).href),
  )
  expect(addresses).toEqual([
    plan,
    `${plan}#second-part`,
    at('other/deep/Café.md').href,
    plan,
    `${at('notes/start.md').href}#far-away`,
    plan,
    plan,
  ])
  // What is not there stays as it is written, and nothing in it runs.
  const text = page.locator('article')
  await expect(text).toContainText('[[Nowhere]] and [[1]]')
  await expect(text).toContainText('[[<img src=x onerror="document.title=\'bad\'">]]')
  await expect(text).toContainText('[[javascript:alert(1)]] and [[constructor]]')
  await expect(text).toContainText('[[Plan]] ![[Plan]]')
  await expect(page).toHaveTitle('Start')

  await links(page).nth(4).click()
  await expect(page.locator('#far-away')).toBeInViewport()
  await links(page).nth(1).click()
  await expect(page).toHaveURL(`${plan}#second-part`)
  await expect(page.locator('h1')).toContainText('Plan')
  // The list of links to a document knows them, too.
  await page.locator('.backlinks summary').click()
  await expect(page.locator('.backlinks .files > li > a')).toHaveText(['start.md', 'plain.md'])
  await expect(page.locator('.backlinks .hits a').first()).toContainText('Plan, the second part')
})

test('follows a change of the file, and reads no folders without a name', async ({
  page,
  context,
  at,
}) => {
  const { href } = at('plain.md')
  await page.goto(href)
  await expect(links(page)).toHaveText(['Plan'])
  // Only the document with names asks for them.
  const asked = await hear(context, 'named')
  await writeFile(fileURLToPath(href), '# Plain\n\n[[Plan]] and [[Nowhere]]\n')
  await asked()
  await expect(links(page)).toHaveText(['Plan'])
  await expect(page.locator('article p')).toHaveText('Plan and [[Nowhere]]')
})

import { expect, test } from './extension'

const section = (i: number) => `## Part ${i}\n\nText ${i}\n\n\`\`\`js\nconst a${i} = 1\n\`\`\`\n`
const long = `# Long\n\n${Array.from({ length: 1500 }, (_, i) => section(i)).join('\n')}`

test('shows all of a long document, and reaches every place in it', async ({ page, file }) => {
  const url = await file('long.md', long)
  await page.goto(url)
  await expect(page.locator('article > .part > h2')).toHaveCount(1500)
  await expect(page.locator('article > .part > h2').nth(700)).toContainText('Part 700')
  await expect(page.locator('.outline a')).toHaveCount(1501)
  await page.goto(`${url}#part-1200`)
  await page.reload()
  await expect(page.locator('#part-1200')).toBeInViewport()
  await expect(page.locator('#part-1200 + p + .code-frame .hljs-keyword')).toBeVisible()
  await expect(page.locator('.outline a[aria-current=true]')).toHaveText('Part 1200')
  await expect(page.locator('.outline a[aria-current=true]')).toBeInViewport()
})

test('shows the text first, then what is around it, then the rest of the text', async ({
  page,
  file,
}) => {
  const url = await file('a.md', `# Top\n\n${'Some text.\n\n'.repeat(5000)}`)
  await page.addInitScript(() => {
    const frames: [boolean, number][] = []
    Object.assign(globalThis, { frames })
    const look = () => {
      const count = document.querySelectorAll('article p').length
      if (count) frames.push([document.querySelector('.sidebar') !== null, count])
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await page.goto(url)
  await expect(page.locator('article p')).toHaveCount(5000)
  const frames = await page.evaluate(() => (globalThis as any).frames as [boolean, number][])
  expect(frames[0]![0]).toBe(false)
  const around = frames.find(([isThere]) => isThere)!
  expect(around[1]).toBe(frames[0]![1])
  expect(around[1]).toBeLessThan(5000)
})

test('shows every row of a long table and a long list once', async ({ page, file }) => {
  const rows = Array.from({ length: 300 }, (_, i) => `Row ${i}`)
  const table = `| a |\n|---|\n${rows.map((row) => `| ${row} |`).join('\n')}`
  const list = rows.map((row) => `- ${row}`).join('\n')
  await page.goto(await file('a.md', `# A\n\n${table}\n\n## B\n\n${list}\n`))
  await expect(page.locator('article td')).toHaveText(rows)
  await expect(page.locator('article li')).toHaveText(rows)
  await expect(page.locator('article h2')).toHaveAttribute('id', 'b')
})

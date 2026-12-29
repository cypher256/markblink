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

import { chmod, mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from './extension'

test.use({ viewport: { width: 1300, height: 800 } })

test('shows the project as a tree, and filters it', async ({ page, file }) => {
  const root = new URL('.', await file('README.md', '# Read me\n'))
  const files = {
    '.git/HEAD': '',
    'picture.png': '',
    '10.md': '# Ten\n',
    '2.md': '# Two\n',
    'docs/guide.md': '# Guide\n',
    ['docs/api/ガイド.md'.normalize('NFD')]: '# API\n',
    'node_modules/x/guide.md': '# Not mine\n',
    'empty/a.txt': '',
  }
  for (const [name, content] of Object.entries(files)) {
    const path = fileURLToPath(new URL(encodeURI(name), root))
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, content)
  }
  await page.goto(new URL('docs/guide.md', root).href)
  await page.locator('.sidebar-tabs button').nth(1).click()
  const tree = page.locator('.tree')
  const documents = tree.locator('li > a')
  const folder = (name: string) => tree.locator('summary', { hasText: name })
  await expect(tree.locator('li:not(:has(> .others)) > details > summary')).toHaveText([
    'docs',
    'api',
    'empty',
    'node_modules',
  ])
  await expect(documents).toHaveText(['guide.md', '2.md', '10.md', 'README.md'])
  await expect(tree.locator('[aria-current]')).toHaveText('guide.md')

  // A folder without Markdown shows at once what else it has.
  await folder('empty').click()
  await expect(documents.filter({ hasText: 'a.txt' })).toBeVisible()
  await folder('empty').click()
  await expect(documents.filter({ hasText: 'a.txt' })).toBeHidden()
  await folder('api').click()
  await expect(documents).toHaveCount(5)
  await documents.filter({ hasText: '10.md' }).click()
  await expect(page.locator('h1')).toHaveText('Ten')
  // The folders stay as they were.
  await expect(documents).toHaveCount(5)

  const filter = tree.getByRole('searchbox')
  await filter.fill('GUIDE')
  await expect(documents).toHaveText(['guide.md'])
  await expect(tree.locator('summary')).toHaveText(['docs'])
  await filter.fill('api ガイド')
  await expect(documents).toHaveCount(1)
  await filter.fill('nothing like this')
  await expect(documents).toHaveCount(0)
  await expect(tree.getByRole('status')).toBeVisible()
  await filter.fill('')
  await expect(documents).toHaveCount(5)
})

test('shows the folders on the way to a document', async ({ page, file }) => {
  const root = new URL('.', await file('top.md', '# Top\n'))
  const folder = new URL('a/b c/#1/d/', root).href.replace('#', '%23')
  await mkdir(fileURLToPath(folder), { recursive: true })
  await writeFile(fileURLToPath(new URL('x.md', folder)), '# X\n')
  await page.goto(new URL('x.md', folder).href)
  const crumbs = page.locator('.crumbs li')
  await expect(crumbs).toHaveText(['…', 'a', 'b c', '#1', 'd', 'x.md'])
  await crumbs.nth(2).getByRole('link').click()
  await expect(page.locator('h1')).toHaveText('b c')
  await expect(crumbs.last()).toHaveText('b c')
})

test('says which folder cannot be read, and shows the others', async ({ page, file }) => {
  test.skip(process.platform === 'win32', 'Folders are locked in another way')
  const url = await file('top.md', '# Top\n')
  const [locked, open] = ['locked', 'open'].map((name) => fileURLToPath(new URL(name, url)))
  for (const folder of [locked!, open!]) {
    await mkdir(folder)
    await writeFile(`${folder}/inside.md`, '# Inside\n')
  }
  await mkdir(fileURLToPath(new URL('.git', url)))
  await chmod(locked!, 0o000)
  try {
    await page.goto(url)
    await page.locator('.sidebar-tabs button').nth(1).click()
    const tree = page.locator('.tree')
    await tree.locator('summary', { hasText: 'locked' }).click()
    await expect(tree.locator('details p')).toHaveText(/permission|権限がありません/)
    await tree.locator('summary', { hasText: 'open' }).click()
    await expect(tree.locator('li > a')).toHaveText(['inside.md', 'top.md'])
    await tree.getByRole('searchbox').fill('inside')
    await expect(tree.locator('li > a')).toHaveText(['inside.md'])
  } finally {
    await chmod(locked!, 0o700)
  }
})

test('takes a filter that is typed before the tree is there', async ({ page, file }) => {
  const other = await file('other.md', '# B\n')
  await mkdir(fileURLToPath(new URL('.git', other)))
  await page.goto(await file('a.md', '# A\n'))
  await expect(page.locator('.sidebar')).toBeVisible()
  await page.evaluate(() => {
    document.querySelectorAll<HTMLElement>('.sidebar-tabs button')[1]!.click()
    const filter = document.querySelector<HTMLInputElement>('.tree input')!
    filter.value = 'other'
    filter.dispatchEvent(new Event('input'))
  })
  await expect(page.locator('.tree li > a').first()).toHaveText('other.md')
})

test('keeps the filter for the documents it finds, and drops it for others', async ({
  page,
  file,
}) => {
  await file('note 1.md', '# One\n')
  await file('note 2.md', '# Two\n')
  const other = await file('other.md', '# Other\n')
  // The top of a project, so that the tree goes no further up.
  await mkdir(fileURLToPath(new URL('.git', other)))
  await page.goto(other)
  await page.locator('.sidebar-tabs button').nth(1).click()
  const tree = page.locator('.tree')
  const filter = tree.getByRole('searchbox')
  await expect(tree.locator('li > a')).toHaveCount(3)
  await filter.fill('note')
  await page.reload()
  await expect(filter).toHaveValue('note')
  for (const [name, title] of [
    ['note 1.md', 'One'],
    ['note 2.md', 'Two'],
  ] as const) {
    await tree.locator('li a', { hasText: name }).click()
    await expect(page.locator('h1')).toHaveText(title)
    await expect(filter).toHaveValue('note')
    await expect(tree.locator('li > a')).toHaveCount(2)
  }
  // Going back is part of the same search, even to a document that the filter hides.
  await page.goBack()
  await page.goBack()
  await expect(page.locator('h1')).toHaveText('Other')
  await expect(filter).toHaveValue('note')
  await page.goForward()
  await expect(page.locator('h1')).toHaveText('One')
  await page.goto(other)
  await expect(filter).toHaveValue('')
  await expect(tree.locator('[aria-current]')).toHaveText('other.md')
})

test('goes up from the folder of a document, and down again', async ({ page, file }) => {
  const root = new URL('.', await file('top.md', '# Top\n'))
  await mkdir(fileURLToPath(new URL('sub/.git', root)), { recursive: true })
  await writeFile(fileURLToPath(new URL('sub/a.md', root)), '# A\n')
  await page.goto(new URL('sub/a.md', root).href)
  await page.locator('.sidebar-tabs button').nth(1).click()
  const documents = page.locator('.tree li > a')
  await expect(documents).toHaveText(['a.md'])
  await page.locator('.tree-head button').click()
  await expect(documents).toHaveText(['a.md', 'top.md'])

  const down = page.locator('.tree-top')
  await expect(down).toHaveCSS('opacity', '0')
  await page.locator('.tree summary', { hasText: 'sub' }).hover()
  await expect(down).toHaveCSS('opacity', '1')
  await down.click()
  await expect(page.locator('.tree-head a')).toHaveText('sub')
  await expect(documents).toHaveText(['a.md'])
})

test('opens a folder that is pressed just before the tree is drawn anew', async ({
  page,
  file,
}) => {
  const root = new URL('.', await file('README.md', '# Read me\n'))
  await mkdir(fileURLToPath(new URL('.git/', root)))
  await mkdir(fileURLToPath(new URL('docs/', root)))
  await writeFile(fileURLToPath(new URL('docs/guide.md', root)), '# Guide\n')
  await page.goto(new URL('README.md', root).href)
  const tab = page.locator('.sidebar-tabs button').nth(1)
  await tab.click()
  await expect(page.locator('.tree summary')).toHaveText(['docs'])
  await page.evaluate(async () => {
    const folder = document.querySelector<HTMLElement>('.tree summary')!
    document.querySelectorAll<HTMLElement>('.sidebar-tabs button')[1]!.click()
    while (folder.isConnected) await new Promise(requestAnimationFrame)
    // Chrome tells about a press a moment later, when the old tree may be gone.
    folder.click()
  })
  await expect(page.locator('.tree li > a')).toHaveText(['guide.md', 'README.md'])
})

test('keeps the open folders while the tab shows another project', async ({ page, file }) => {
  const root = new URL('.', await file('top.md', '# Top\n'))
  const files = ['book/.git/HEAD', 'book/en/x.md', 'book/ja/y.md', 'other/.git/HEAD', 'other/z.md']
  for (const name of files) {
    const path = fileURLToPath(new URL(name, root))
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, `# ${name}\n`)
  }
  const book = new URL('book/ja/y.md', root).href
  await page.goto(book)
  await page.locator('.sidebar-tabs button').nth(1).click()
  const documents = page.locator('.tree li > a')
  await expect(documents).toHaveText(['y.md'])
  await page.locator('.tree summary', { hasText: 'en' }).click()
  await expect(documents).toHaveText(['x.md', 'y.md'])

  await page.goto(new URL('other/z.md', root).href)
  await expect(documents).toHaveText(['z.md'])
  await page.goto(book)
  await expect(documents).toHaveText(['x.md', 'y.md'])
})

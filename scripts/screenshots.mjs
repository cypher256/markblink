// Makes the pictures for the store: the real extension in each language, and the promotional ones.
import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'

await mkdir('store/images', { recursive: true })

const temporary = () => mkdtemp(join(tmpdir(), 'markblink-'))

/** A copy that knows only one language, because Chrome takes its own from the system. */
async function inLanguage(language) {
  const folder = await temporary()
  await cp('dist', folder, { recursive: true })
  await rename(join(folder, '_locales', language), join(folder, 'messages'))
  await rm(join(folder, '_locales'), { recursive: true })
  await mkdir(join(folder, '_locales'))
  await rename(join(folder, 'messages'), join(folder, '_locales', language))
  const manifest = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8'))
  await writeFile(
    join(folder, 'manifest.json'),
    JSON.stringify({ ...manifest, default_locale: language }),
  )
  return folder
}

/** The demo document inside a small project, so that the sidebar has something to show. */
async function makeProject(language, name) {
  const project = join(await temporary(), 'Work', 'Projects', 'harbor')
  const files = [
    '.git/HEAD',
    'CHANGELOG.md',
    'README.md',
    'docs/api/authentication.md',
    'docs/api/events.md',
    'docs/guides/deploy.md',
    'docs/guides/getting-started.md',
    'docs/roadmap.md',
    'packages/web/README.md',
  ]
  for (const file of files) {
    await mkdir(dirname(join(project, file)), { recursive: true })
    await writeFile(join(project, file), `# ${file}\n`)
  }
  await cp(join('store/demo', language), join(project, 'docs'), { recursive: true })
  // Nothing has changed since the browser started.
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000)
  for (const file of await readdir(project, { recursive: true }))
    await utimes(join(project, file), yesterday, yesterday)
  return join(project, 'docs', name)
}

for (const [language, name, word, other, edits] of [
  [
    'en',
    'plan.md',
    'help',
    'pricing.md',
    [
      ['10,000 visitors', '20,000 visitors'],
      [
        '- [ ] Translate the help pages',
        '- [x] Translate the help pages\n- [ ] Send the invitations',
      ],
      ['| Payment check | Mia   |    2 |\n', ''],
    ],
  ],
  [
    'ja',
    '計画.md',
    'ヘルプ',
    '価格.md',
    [
      ['1万人の来店', '2万人の来店'],
      ['- [ ] ヘルプを書く', '- [x] ヘルプを書く\n- [ ] 招待状を送る'],
      ['| 支払い確認 | 佐藤 |    2 |\n', ''],
    ],
  ],
]) {
  const extension = await inLanguage(language)
  const context = await chromium.launchPersistentContext(await temporary(), {
    executablePath: process.env.MARKBLINK_CHROME || undefined,
    headless: false,
    viewport: { width: 1280, height: 800 },
    args: [
      '--headless=new',
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
    ],
  })
  const page = await context.newPage()
  const path = await makeProject(language, name)
  const url = pathToFileURL(path).href
  const shoot = async (number) => {
    await page.waitForTimeout(500)
    await page.screenshot({ path: `store/images/${language}-${number}.png` })
  }
  const open = async (colorScheme) => {
    await page.emulateMedia({ colorScheme })
    await page.goto(url)
    await page.locator('.diagram svg').first().waitFor({ state: 'attached' })
  }
  const showTab = (number) => page.locator('.sidebar-tabs button').nth(number).click()

  await open('light')
  await shoot(1)

  await showTab(1)
  for (const folder of ['guides', 'api'])
    await page.locator('.tree summary', { hasText: folder }).click()
  await page.mouse.move(700, 700)
  await shoot(2)

  await showTab(0)
  await page.keyboard.press('Alt+Shift+L')
  await page.locator('.look-slider input').first().fill('700')
  await page.locator('.look-panel input[type=radio]').nth(4).check()
  await shoot(3)
  await page.locator('.look-reset').click()
  await page.keyboard.press('Alt+Shift+L')

  const halves = []
  for (const colorScheme of ['light', 'dark']) {
    await open(colorScheme)
    await page.waitForTimeout(500)
    halves.push((await page.screenshot()).toString('base64'))
  }
  await page.goto('about:blank')
  await page.setContent(`<style>
    body { margin: 0; }
    img { position: absolute; }
    img + img { clip-path: polygon(56% 0, 100% 0, 100% 100%, 44% 100%); }
  </style>${halves.map((half) => `<img src="data:image/png;base64,${half}">`).join('')}`)
  await shoot(4)

  await open('light')
  await page.keyboard.press('ControlOrMeta+Shift+F')
  await page.locator('.tree input').fill(word)
  await page.locator('.hits').first().waitFor()
  let text = await readFile(path, 'utf8')
  for (const [before, after] of edits) text = text.replace(before, after)
  await writeFile(path, text)
  /** Points at the line beside the item that says something else now. */
  const point = async () => {
    const item = page.locator('li[data-markblink-new]').first()
    await item.waitFor()
    const { x, y, height } = await item.boundingBox()
    await page.mouse.move(x - 32, y + height / 2)
    await page.locator('.change-note').waitFor()
  }
  // The results follow the file a moment later.
  await page.waitForTimeout(12_000)
  await point()
  await shoot(5)

  // All marks at once, for the explanation in the README.
  await page.locator('.tree input').fill('')
  await writeFile(join(dirname(path), other), '# Changed\n')
  await page.locator('.tree a[data-changed]', { hasText: other }).waitFor()
  await page
    .locator('article h2')
    .nth(1)
    .evaluate((heading) => heading.scrollIntoView())
  await page.evaluate(() => scrollBy(0, -160))
  await page.mouse.move(700, 700)
  await page.waitForTimeout(500)
  await point()
  await page.waitForTimeout(500)
  await page.screenshot({
    path: `store/images/${language}-marks.png`,
    clip: { x: 0, y: 0, width: 1280, height: 560 },
  })
  await context.close()
}

const browser = await chromium.launch({ executablePath: process.env.MARKBLINK_CHROME || undefined })
for (const [name, width, height] of [
  ['small', 440, 280],
  ['marquee', 1400, 560],
  ['social', 1280, 640],
]) {
  const page = await browser.newPage({ viewport: { width, height } })
  await page.goto(pathToFileURL(resolve('store/promo', `${name}.html`)).href)
  await page.screenshot({ path: `store/images/promo-${name}.png` })
}
await browser.close()

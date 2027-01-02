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

/** A picture of orders in four months. */
const drawBars = (values, i) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="260" font-family="sans-serif" font-size="22" text-anchor="middle"><rect width="720" height="260" fill="#fff"/>${values
    .map(
      (value, month) =>
        `<rect x="${50 + month * 165}" y="${215 - value * 1.6}" width="110" height="${value * 1.6}" rx="6" fill="${['#8f86e8', '#5b4fd6'][i]}"/><text x="${105 + month * 165}" y="${205 - value * 1.6}" fill="#1f2329">${value}</text><text x="${105 + month * 165}" y="245" fill="#5b6470">${month + 1}</text>`,
    )
    .join('')}</svg>\n`

for (const [language, name, word, other, edits, reports] of [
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
    {
      name: 'report',
      text: (i) =>
        `# Orders\n\n${['Orders grew by 46% in four months.', 'Orders more than doubled in four months.'][i]}\n\n![Orders in each month](orders.svg)\n\n| Shop | Orders |\n|---|--:|\n| Oslo | 120 |\n| Rome | ${[115, 182][i]} |\n`,
    },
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
    {
      name: '報告',
      text: (i) =>
        `# 注文の数\n\n${['注文は、4か月で46%増えました。', '注文は、4か月で2倍を超えました。'][i]}\n\n![月ごとの注文の数](orders.svg)\n\n| 店 | 注文 |\n|---|--:|\n| 東京 | 120 |\n| 大阪 | ${[115, 182][i]} |\n`,
    },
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
  await showTab(1)
  for (const folder of ['guides', 'api'])
    await page.locator('.tree summary', { hasText: folder }).click()
  await page.mouse.move(700, 700)
  await shoot(2)

  await showTab(0)
  await page.keyboard.press('Alt+Shift+L')
  await page.locator('.look-slider input').first().fill('700')
  await page.locator('[name=markblink-font]').nth(1).check()
  await page.locator('.look-panel [data-theme=sepia] input').check()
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

  // Only a document that was read can have a dot later.
  await page.goto(pathToFileURL(join(dirname(path), other)).href)
  await page.waitForTimeout(3000)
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
  // Down and a little up again, because the buttons come back on the way up.
  for (const by of [245, -80]) {
    await page.evaluate((by) => scrollBy(0, by), by)
    await page.waitForTimeout(500)
  }
  await point()
  await shoot(5)

  // The same without the search, for the first picture.
  await showTab(0)
  await point()
  await shoot(1)
  await showTab(1)

  // All marks at once, for the explanation in the README.
  await page.locator('.tree input').fill('')
  await writeFile(join(dirname(path), other), '# Changed\n')
  await page.locator('.tree a[data-changed]', { hasText: other }).waitFor()
  await page
    .locator('article h2')
    .nth(1)
    .evaluate((heading) => heading.scrollIntoView())
  // The buttons come back on the way up, which must not be one step with the way down.
  await page.waitForTimeout(500)
  await page.evaluate(() => scrollBy(0, -160))
  await page.mouse.move(700, 700)
  await page.waitForTimeout(500)
  await point()
  await page.waitForTimeout(500)
  await page.screenshot({
    path: `store/images/${language}-marks.png`,
    clip: { x: 0, y: 0, width: 1280, height: 560 },
  })

  // Both versions, with a picture that is drawn again.
  const report = join(dirname(path), `${reports.name}.md`)
  for (const [i, values] of [
    [48, 62, 55, 70],
    [48, 62, 88, 104],
  ].entries()) {
    await page.goto('about:blank')
    await writeFile(join(dirname(path), 'orders.svg'), drawBars(values, i))
    await writeFile(report, reports.text(i))
    await page.goto(pathToFileURL(report).href)
    await page.locator('article img').waitFor()
    // Until the page has looked at the file and the picture, and they are remembered.
    await page.waitForTimeout(3000)
  }
  await page.locator('.compare-button').click()
  await page.mouse.move(700, 700)
  await page.waitForTimeout(500)
  await page.screenshot({
    path: `store/images/${language}-compare.png`,
    clip: { x: 0, y: 0, width: 1280, height: 672 },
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

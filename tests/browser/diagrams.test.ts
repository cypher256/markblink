import type { Page } from '@playwright/test'
import { expect, test } from './extension'

const block = (language: string, text: string) => `\`\`\`${language}\n${text}\n\`\`\`\n\n`
/** Graphviz would need minutes to arrange this. */
function tangle(): string {
  let seed = 12345
  const name = () => `n${((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % 1000}`
  return Array.from({ length: 3000 }, () => `${name()} -> ${name()}`).join('\n')
}
const drawings = (page: Page, theme: 'light' | 'dark') => page.locator(`.diagram-${theme} svg`)

test('draws PlantUML and Graphviz for both themes', async ({ page, file }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(
    await file(
      'a.md',
      block('plantuml', '@startuml\nAlice -> Bob : Hello\n@enduml') +
        block('puml', 'class 顧客\nclass 注文\n顧客 --> 注文') +
        block('dot', 'digraph { 開始 -> 終了 }') +
        block('graphviz', 'graph { a [URL="#part"]; a -- b [color=red] }') +
        block('mermaid', 'graph LR\n  M --> N'),
    ),
  )
  await expect(drawings(page, 'dark')).toHaveCount(5)
  await expect(drawings(page, 'light')).toHaveCount(5)
  for (const [i, text] of ['Alice', '顧客', '開始', 'a', 'M'].entries()) {
    await expect(drawings(page, 'dark').nth(i)).toBeVisible()
    await expect(drawings(page, 'dark').nth(i)).toContainText(text)
    await expect(drawings(page, 'light').nth(i)).toContainText(text)
  }
  await expect(page.locator('.diagram-error')).toHaveCount(0)
  // Names of parts are not used twice, or a drawing would take parts of another one.
  const names = await page
    .locator('.diagram > div')
    .evaluateAll((all) =>
      all.flatMap((one) => [...new Set([...one.querySelectorAll('[id]')].map(({ id }) => id))]),
    )
  expect(new Set(names).size).toBe(names.length)
  // What the writer has colored stays on white paper, and the rest has the colors of the page.
  const ground = (i: number) => drawings(page, 'dark').nth(i)
  await expect(ground(3)).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await expect(ground(2)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  await expect(ground(2).locator('ellipse').first()).toHaveCSS('stroke', 'rgb(223, 227, 232)')
  await expect(ground(3).locator('a')).toHaveAttribute('xlink:href', '#part')
  await page.locator('.diagram .plus-button').nth(3).click()
  const enlarged = page.locator('dialog .diagram-dark svg')
  await expect(enlarged).toBeVisible()
  await expect(enlarged).toHaveCSS('background-color', 'rgb(255, 255, 255)')
})

test('says what is wrong in a diagram, and keeps its source', async ({ page, file }) => {
  await page.goto(
    await file(
      'a.md',
      block('plantuml', '@startuml\nA -> -> B ((\n@enduml') +
        block('plantuml', `@startuml\n!while 1==1\n!$i=1\n!endwhile\nA -> B\n@enduml`) +
        block('plantuml', `@startuml\n${'A -> B\n'.repeat(1500)}@enduml`) +
        block('dot', 'digraph { a -> }') +
        block('dot', 'digraph { last }'),
    ),
  )
  await expect(drawings(page, 'light')).toHaveCount(1)
  await expect(page.locator('.diagram-error')).toHaveText([
    /line 2: Syntax Error/,
    /line \d+: /,
    /Diagram too large/,
    /syntax error/,
  ])
  await expect(page.locator('pre code').first()).toContainText('A -> -> B ((')
  // What is wrong comes first.
  const top = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((one) => one.getBoundingClientRect().top)
  expect(await top('.diagram-error')).toBeLessThan(await top('.code-frame pre'))
})

test('nothing in a diagram runs, or is loaded', async ({ page, context, file }) => {
  // PlantUML would look here for what it has not brought along.
  for (const name of ['themes.js', 'emoji.js', 'openiconic.js', 'c4.min.js'])
    await file(name, 'document.title = "bad"')
  await file('other.puml', 'A -> Secret')
  const requests: string[] = []
  context.on('request', (request) => requests.push(request.url()))
  await page.goto(
    await file(
      'a.md',
      '# Safe\n\n' +
        block(
          'plantuml',
          '@startuml\n!theme cerulean\nA -> B : <:smile:> <&key> [[javascript:document.title=1 x]] <img:https://127.0.0.1:9/x.png>\n@enduml',
        ) +
        block('plantuml', '@startuml\n!include <C4/C4_Context>\nA -> B\n@enduml') +
        block('plantuml', '@startuml\n!include other.puml\nA -> B\n@enduml') +
        block('plantuml', '@startuml\n!include https://127.0.0.1:9/x.puml\nA -> B\n@enduml') +
        block(
          'dot',
          'digraph { c [color="url(https://127.0.0.1:9/a.svg#x)", style=filled, fillcolor="url(https://127.0.0.1:9/b.svg#x)", fontname="url(https://127.0.0.1:9/c)"]; a [URL="javascript:document.title=1", label="<script>document.title=1</script>", image="https://127.0.0.1:9/x.png"]; b [URL="https://example.invalid/", stylesheet="https://127.0.0.1:9/x.css"] }',
        ),
    ),
  )
  await expect(drawings(page, 'light')).toHaveCount(2)
  await expect(drawings(page, 'dark')).toHaveCount(2)
  await expect(page.locator('.diagram-error')).toHaveCount(3)
  await expect(page).toHaveTitle('Safe')
  const unsafe = 'script, style, image, [style], foreignObject, [onclick], [*|href^="javascript"]'
  await expect(page.locator('.diagram').locator(unsafe)).toHaveCount(0)
  const others = requests.filter((url) => !/^(?:chrome-extension|data|blob):|\/a\.md$/.test(url))
  expect(others).toEqual([])
  await expect(page.locator('body')).not.toContainText('Secret')
})

test('gives up a diagram that takes too long, while the page goes on', async ({ page, file }) => {
  await page.goto(
    await file('a.md', block('dot', `digraph { ${tangle()} }`) + block('dot', 'digraph { last }')),
  )
  await expect(page.locator('article')).toBeVisible()
  await page.keyboard.press('Alt+Shift+L')
  await expect(page.locator('.look-panel')).toBeVisible()
  await expect(drawings(page, 'light')).toContainText('last')
  await expect(page.locator('.diagram-error')).toHaveText(/takes too long/)
})

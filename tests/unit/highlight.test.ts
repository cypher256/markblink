import { readFileSync } from 'node:fs'
import hljs from 'highlight.js'
import { expect, test } from 'vitest'
import { highlight } from '../../src/features/code/highlight'
import { languages } from '../../src/features/code/languages'

test('knows the same names as the library', () => {
  for (const [name, { aliases }] of Object.entries(languages))
    expect([name, aliases?.split(' ') ?? []]).toEqual([name, hljs.getLanguage(name)!.aliases ?? []])
})

test('knows which languages can appear inside others', () => {
  for (const [name, { inside }] of Object.entries(languages)) {
    const source = readFileSync(`node_modules/highlight.js/lib/languages/${name}.js`, 'utf8')
    const found = [...source.matchAll(/subLanguage:\s*(\[[^\]]*\]|'[^']+')/g)]
      .flatMap(([, list]) => [...list!.matchAll(/'([^']+)'/g)].map(([, other]) => other!))
      .filter((other) => other !== name && other in languages)
    expect([name, new Set(inside?.split(' '))]).toEqual([name, new Set(found)])
  }
})

test('gives the same colors as the library', async () => {
  const samples = {
    html: '<style>a { color: red }</style><script>const a = `x${1}`</script>',
    tsx: 'const a: number = <b className="c">{1}</b>',
    console: '$ echo "a" # b',
    toml: '[a]\nb = 1',
  }
  for (const [language, code] of Object.entries(samples))
    expect(await highlight(code, language)).toBe(hljs.highlight(code, { language }).value)
  expect(await highlight('a', 'nothing')).toBeNull()
  expect(await highlight('a', 'constructor')).toBeNull()
})

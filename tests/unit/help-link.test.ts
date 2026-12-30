import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { Slugger } from '../../src/view/slug'

test('the link to the help leads to a section that is there, in the language of the reader', () => {
  const start = 'https://github.com/cypher256/markblink/blob/main/'
  for (const [language, file] of Object.entries({ en: 'README.md', ja: 'README.ja.md' })) {
    const messages = JSON.parse(
      readFileSync(`static/_locales/${language}/messages.json`, 'utf8'),
    ) as Record<string, { message: string }>
    const url = messages.doubleClickUrl!.message
    const headings = [...readFileSync(file, 'utf8').matchAll(/^## (.+)$/gm)]
    const slugger = new Slugger()
    const targets = headings.map(([, heading]) => `${start}${file}#${slugger.slug(heading!)}`)
    expect(targets, language).toContain(url)
  }
})

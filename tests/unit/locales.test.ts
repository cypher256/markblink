import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

type Messages = Record<string, { message: string; placeholders?: object }>

const read = (language: string) =>
  JSON.parse(readFileSync(`static/_locales/${language}/messages.json`, 'utf8')) as Messages
const english = read('en')

test.each(readdirSync('static/_locales'))('%s says all that English says', (language) => {
  const messages = read(language)
  // Without one of its own, a language leads to the help in English.
  const names = (all: Messages) => Object.keys(all).filter((name) => name !== 'helpUrl')
  expect(names(messages)).toEqual(names(english))
  for (const name of names(messages)) {
    const parts = (all: Messages) => all[name]!.message.match(/\$[A-Z]+\$/g)?.toSorted()
    expect(parts(messages), name).toEqual(parts(english))
    expect(messages[name]!.placeholders, name).toEqual(english[name]!.placeholders)
  }
  // The store takes no more.
  expect(messages.description!.message.length).toBeLessThanOrEqual(132)
})

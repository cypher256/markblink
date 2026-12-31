import { expect, test } from 'vitest'
import { findIn, wordsOf } from '../../src/folder/search'
import { locateLine } from '../../src/view/found-text'

const root = 'file:///p/'
const find = (typed: string, text: string, path = 'a.md') =>
  findIn(root + path, root, text, wordsOf(typed))

test('finds lines with all words, in any order and case', () => {
  const text = '# One\n\nBeta and ALPHA\nalpha only\r\nalpha beta (改)\n'
  expect(find('alpha beta', text)?.hits).toEqual([
    {
      line: 2,
      text: 'Beta and ALPHA',
      marks: [
        [0, 4],
        [9, 14],
      ],
    },
    {
      line: 4,
      text: 'alpha beta (改)',
      marks: [
        [0, 5],
        [6, 10],
      ],
    },
  ])
  expect(find('(改)', text)?.hits.map(({ line }) => line)).toEqual([4])
  expect(find('gamma', text)).toBeUndefined()
  // Signs mean themselves.
  expect(find('.*', text)).toBeUndefined()
})

test('tells capital letters from small ones when it is asked to', () => {
  const text = 'api and API\nApi\n'
  const exact = (typed: string, path = 'a.md') =>
    findIn(root + path, root, text, wordsOf(typed), true)
  expect(exact('API')?.hits).toEqual([{ line: 0, text: 'api and API', marks: [[8, 11]] }])
  expect(exact('Api api')).toBeUndefined()
  // In the path, too.
  expect(exact('Docs', 'docs/a.md')).toBeUndefined()
  expect(exact('docs', 'docs/a.md')?.hits).toEqual([])
})

test('finds a document by its path, and lines by the words that are not in it', () => {
  expect(find('ガイド', 'Text', encodeURI('docs/ガイド.md'.normalize('NFD')))).toEqual({
    href: root + encodeURI('docs/ガイド.md'.normalize('NFD')),
    hits: [],
    more: 0,
  })
  expect(find('docs plan', 'The plan\n', 'docs/a.md')?.hits).toHaveLength(1)
  expect(find('docs plan', 'Nothing\n', 'docs/a.md')).toBeUndefined()
})

test('counts the lines that are too many, and shortens long ones around the word', () => {
  const many = find('x', 'x x\n'.repeat(12))!
  expect(many.hits).toHaveLength(5)
  expect(many.more).toBe(7)
  const [hit] = find('here', `${'a '.repeat(500)}here${' b'.repeat(500)}`)!.hits
  expect(hit!.text.length).toBeLessThan(200)
  expect(hit!.marks.map(([from, to]) => hit!.text.slice(from, to))).toEqual(['here'])
})

test('shows a line as a reader sees it, unless the word is only in the source', () => {
  const show = (typed: string) => find(typed, '| [A](x.md) &nbsp;|&nbsp; **B c** |')!.hits[0]!.text
  expect(show('b')).toBe('| A \u00a0|\u00a0 B c |')
  expect(show('x.md b')).toContain('(x.md)')
  expect(show('nbsp')).toContain('&nbsp;')
})

test('starts a line near the word, and with a whole one', () => {
  const start = (typed: string, line: string) => find(typed, line)!.hits[0]!.text
  expect(start('help', '- [x] Translate the help pages')).toBe('…the help pages')
  expect(start('help', 'The help pages')).toBe('The help pages')
  expect(start('設計', 'これはとても長い文の中にある設計の話')).toBe('…文の中にある設計の話')
  expect(start('word', `${'x'.repeat(40)}word`)).toBe('…word')
})

test('locates a line of the source in the text of the page', () => {
  const source = '# Plan\n\n- **the** [same](b.md) word\n\nText\n\n1. the same word\n\nend\n'
  const page = 'Plan\nthe same word\nText\nthe same word\nend'
  const second = page.lastIndexOf('the same')
  expect(locateLine(source, 2, ['same'], page)).toBe(page.indexOf('the same'))
  expect(locateLine(source, 6, ['same'], page)).toBe(second)
  // Only the address of the link has the word, so the nearest place must do.
  expect(locateLine('a [b](same)\n', 0, ['same'], 'a b\nsame')).toBe(0)
  expect(locateLine('x\n', 0, ['same'], 'nothing')).toBe(-1)
})

import { expect, test } from 'vitest'
import { compare, compareWords, type Known } from '../../src/view/diff'

const version = (...texts: string[]) => texts.map((text): Known => [text, text])
const changes = (old: Known[], now: Known[]) =>
  compare(old, now).map(({ old: i, now: j, before }) => [
    i === undefined ? null : old[i]![1],
    j === undefined ? null : now[j]![1],
    ...(before === undefined ? [] : [now[before]?.[1] ?? 'the end']),
  ])

test('finds what was rewritten, what is new and what is gone', () => {
  const old = version('Title', 'The price is 100 yen.', 'Ask Anna.', 'The end')
  const now = version('Title', 'The price is 120 yen.', 'Something else entirely', 'The end')
  expect(changes(old, now)).toEqual([
    ['The price is 100 yen.', 'The price is 120 yen.'],
    ['Ask Anna.', null, 'Something else entirely'],
    [null, 'Something else entirely'],
  ])
  expect(changes(old, old)).toEqual([])
  expect(changes(version('Two'), version('Two, and much more'))).toEqual([
    ['Two', 'Two, and much more'],
  ])
  expect(changes(old, old.slice(0, 3))).toEqual([['The end', null, 'the end']])
})

test('says nothing about what has only moved, and counts what is there twice', () => {
  const old = version('a', 'b', 'c', 'd')
  expect(changes(old, version('a', 'c', 'd', 'b'))).toEqual([])
  expect(changes(old, version('a', 'b', 'b', 'c', 'd'))).toEqual([[null, 'b']])
  expect(changes(version('x', 'x', 'y'), version('x', 'y'))).toEqual([['x', null, 'y']])
})

test('stays quick when all of a long document is new', () => {
  const long = (word: string) =>
    version(...Array.from({ length: 5000 }, (_, i) => `${word} ${i} of a long document`))
  const start = performance.now()
  expect(compare(long('Line'), long('Row')).length).toBeGreaterThanOrEqual(5000)
  // Nothing in common at all.
  expect(
    compare(long('Line'), version(...Array.from({ length: 5000 }, () => '日本語'))),
  ).toHaveLength(10_000)
  expect(performance.now() - start).toBeLessThan(2000)
})

test('shows the words that differ', () => {
  expect(compareWords('The price is 100 yen.', 'The price is now 120 yen.')).toEqual([
    ['same', 'The price is '],
    ['old', '100'],
    ['new', 'now 120'],
    ['same', ' yen.'],
  ])
  expect(compareWords('', 'New')).toEqual([['new', 'New']])
  expect(compareWords('Same', 'Same')).toEqual([['same', 'Same']])
  const pieces = compareWords('期限は3月です。', '期限は5月です。')
  expect(
    pieces
      .filter(([kind]) => kind !== 'new')
      .map(([, text]) => text)
      .join(''),
  ).toBe('期限は3月です。')
  expect(
    pieces
      .filter(([kind]) => kind !== 'old')
      .map(([, text]) => text)
      .join(''),
  ).toBe('期限は5月です。')
})

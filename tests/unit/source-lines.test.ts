import { expect, test } from 'vitest'
import { type Fence, nextFence, readLine } from '../../src/view/source-lines'

test('keeps every character of a line', () => {
  const lines = [
    '',
    '# A',
    '- [x] **b** `c` [d](e "f") <br>',
    '> 1. x',
    '  text ** `',
    '***',
    '\t| a |',
  ]
  for (const line of lines)
    expect(
      readLine(line, null)
        .map(([, text]) => text)
        .join(''),
    ).toBe(line)
})

test('finds the parts of a line', () => {
  expect(readLine('- a **b** `` c`d `` [e](f)', null)).toEqual([
    ['mark', '- '],
    [null, 'a '],
    ['strong', '**b**'],
    [null, ' '],
    ['code', '`` c`d ``'],
    [null, ' '],
    ['link', '[e](f)'],
  ])
})

test('does not get stuck in a long line', () => {
  for (const part of ['[a](', '<a ', '**a', '`', '[', '- ', '* ']) {
    const [short, long] = [4999, 1_000_000].map((length) => part.repeat(length / part.length))
    const text = (line: string) => readLine(line, null).map(([, text]) => text)
    expect(text(short!).join('')).toBe(short)
    // Nothing is looked for in it.
    expect(text(long!)).toEqual([long])
  }
})

test('knows where a code block ends', () => {
  const after = (...lines: string[]) =>
    lines.reduce<Fence | null>((open, line) => nextFence(line, open), null)
  expect(after('````js', '```', '# no title')).not.toBeNull()
  expect(after('````js', '```', '````')).toBeNull()
  expect(after('```js', '~~~')).not.toBeNull()
  expect(after('```a``` text')).toBeNull()
})

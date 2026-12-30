import { expect, test } from 'vitest'
import { findLinks } from '../../src/folder/links'

const target = 'file:///p/docs/my%20guide.md'
const rows = (text: string, from = 'file:///p/a.md') =>
  findLinks(from, text, target)?.hits.map(({ line, text, words }) => [line, text, words![0]])

test('finds links in every way that Markdown has for them', () => {
  expect(rows('# A\n\n- See [the **guide**](docs/my%20guide.md#top "Title") first\n')).toEqual([
    [2, 'See the guide first', 'the guide'],
  ])
  expect(rows('[one](<docs/my guide.md>) and [two](./docs/../docs/my%20guide.md?x)')).toEqual([
    [0, 'one and two', 'one'],
  ])
  expect(rows('[![icon](a(1).png)](docs/my%20guide.md)')).toEqual([[0, 'icon', 'icon']])
  expect(rows('<a class="x" href="docs/my%20guide.md">Guide</a>')).toEqual([[0, 'Guide', 'Guide']])
  const text = 'Read [this][g] or [G].\n\n[g]: docs/my%20guide.md\n'
  expect(rows(text)).toEqual([[0, 'Read this or [G].', 'this']])
  expect(rows('[up](my%20guide.md)', 'file:///p/docs/b.md')).toHaveLength(1)
  expect(rows('[a](/p/docs/my%20guide.md)')).toHaveLength(1)
})

test('finds only links, and only to this document', () => {
  for (const text of [
    'my guide.md',
    '[x](my%20guide.md)',
    '[x](docs/my%20guide.mdx) [y](docs/guide.md) [z](https://example.com/docs/my%20guide.md)',
    '![x](docs/my%20guide.md)',
    '`[x](docs/my%20guide.md)` and ``a ` [x](docs/my%20guide.md)``',
    '```\n[x](docs/my%20guide.md)\n```',
    '- a\n\n  ~~~md\n  [x](docs/my%20guide.md)\n  ~~~',
    '<!-- [x](docs/my%20guide.md) -->',
    '[^1]: docs/my%20guide.md',
  ])
    expect(rows(text), text).toBeUndefined()
  // A document does not link to itself.
  expect(rows('[x](my%20guide.md)', target)).toBeUndefined()
  // After code, links count again.
  expect(rows('```\ncode\n```\n\n[x](docs/my%20guide.md)\n')).toEqual([[4, 'x', 'x']])
})

test('shows a line as a reader sees it', () => {
  const link = '[**4. B**](docs/my%20guide.md)'
  expect(rows(`| [3. A](a.md) &nbsp;|&nbsp; ${link} &rarr; &#3647; |`)).toEqual([
    [0, '3. A \u00a0|\u00a0 4. B → ฿', '4. B'],
  ])
  expect(rows('See [`my &amp; <b>.md`](docs/my%20guide.md) and `[i](j)` or `<i>` now')).toEqual([
    [0, 'See my &amp; <b>.md and [i](j) or <i> now', 'my &amp; <b>.md'],
  ])
  expect(rows('[`g`] and [`h`]\n\n[`g`]: docs/my%20guide.md')).toEqual([[0, '[g] and [h]', 'g']])
  expect(rows('| [g][] | b|\n\n[G]: docs/my%20guide.md')).toEqual([[0, 'g | b', 'g']])
  expect(rows(String.raw`\&nbsp; \*[a &lt;b&gt;](docs/my%20guide.md)`)).toEqual([
    [0, '&nbsp; *a <b>', 'a <b>'],
  ])
})

test('shows the text of a link where the mark is not closed', () => {
  expect(rows('<a href="docs/my%20guide.md">Guide')).toEqual([[0, 'Guide', 'Guide']])
  expect(rows('a ` b [x (y) + z?](docs/my%20guide.md)')).toEqual([
    [0, 'a  b x (y) + z?', 'x (y) + z?'],
  ])
  expect(rows(String.raw`\[x](docs/my%20guide.md)`)).toBeUndefined()
})

/** Reading that takes the square of the length would not end before the test has to. */
test('reads a document full of marks without getting stuck', () => {
  const marks = [
    '[',
    '\\[',
    '[a\\[',
    '![',
    '[a][',
    '(',
    '`',
    '~~~\na\n',
    '<a ',
    '<a href=',
    '<!--',
    '<',
    '&',
    '``a`',
  ]
  for (const mark of marks) {
    const text = '[x](docs/my%20guide.md)\n' + mark.repeat(1_000_000 / mark.length)
    expect(rows(text), mark).toEqual([[0, 'x', 'x']])
    expect(rows(text.replace('\n', ' ')), mark).toHaveLength(1)
  }
}, 60_000)

test('knows names however their letters are written', () => {
  const name = 'file:///p/' + encodeURI('ガイド.md'.normalize('NFD'))
  for (const text of ['[x](ガイド.md)', `[x](${encodeURI('ガイド.md')})`, '[x](./ガイド.MD)'])
    expect(findLinks('file:///p/a.md', text, name)?.hits, text).toHaveLength(1)
})

test('shows a few lines of a document, and says how many more there are', () => {
  const found = findLinks('file:///p/a.md', '[x](docs/my%20guide.md)\n\n'.repeat(8), target)!
  expect([found.hits.length, found.more]).toEqual([5, 3])
})

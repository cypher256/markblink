import { expect, test } from 'vitest'
import { renderMarkdown } from '../../src/render/markdown'

const alertTitles = {
  note: 'Note',
  tip: 'Tip',
  important: 'Important',
  warning: 'Warning',
  caution: 'Caution',
}
/** Without the lines of the source, which have tests of their own. */
const renderParts = (text: string) =>
  [...renderMarkdown(text, { alertTitles })].map((part) => ({
    ...part,
    html: part.html.replaceAll(/ data-markblink-line="\d+"/g, ''),
  }))
const render = (text: string) =>
  renderParts(text)
    .filter(({ preview }) => !preview)
    .map(({ html }) => html)
    .join('')
    .trim()

test('tables and strikethrough', () => {
  expect(render('| a |\n|:-:|\n| b |')).toContain('<td style="text-align:center">b</td>')
  expect(render('~~old~~')).toBe('<p><s>old</s></p>')
})

test('links full addresses but not file names', () => {
  expect(render('https://example.com/a')).toContain('<a href="https://example.com/a">')
  expect(render('See README.md')).toBe('<p>See README.md</p>')
})

test('task lists', () => {
  const html = render('- [ ] to do\n- [x] done\n- [link](a.md)\n- [y] text')
  expect(html).toContain(
    '<li class="task-list-item"><input type="checkbox" disabled=""> to do</li>',
  )
  expect(html).toContain('<input type="checkbox" disabled="" checked=""> done')
  expect(html).toContain('<li><a href="a.md">link</a></li>')
  expect(html).toContain('<li>[y] text</li>')
})

test('footnotes', () => {
  const html = render('Text[^1]\n\n[^1]: Source')
  expect(html).toContain('href="#fn1"')
  expect(html).toContain('Source')
})

test('alerts', () => {
  expect(render('> [!NOTE]\n> Read **this**')).toBe(
    '<blockquote class="alert alert-note">\n<p class="alert-title">Note</p>\n' +
      '<p>Read <strong>this</strong></p>\n</blockquote>',
  )
  expect(render('> [!tip]\n>\n> - a')).toContain('<p class="alert-title">Tip</p>\n<ul>')
  expect(render('> [!OTHER]\n> x')).not.toContain('alert')
  expect(render('> Text [!NOTE]')).not.toContain('alert')
})

test('line breaks in Chinese and Japanese do not become spaces', () => {
  expect(render('日本語の\n文章です。')).toBe('<p>日本語の文章です。</p>')
  expect(render('这是一个\n**句子**。')).toBe('<p>这是一个<strong>句子</strong>。</p>')
  expect(render('ユーザー\n名')).toBe('<p>ユーザー名</p>')
})

test('other line breaks stay', () => {
  expect(render('two\nwords')).toBe('<p>two\nwords</p>')
  expect(render('한국어\n문장')).toBe('<p>한국어\n문장</p>')
  expect(render('日本語\nEnglish')).toBe('<p>日本語\nEnglish</p>')
  expect(render('一行目  \n二行目')).toBe('<p>一行目<br>\n二行目</p>')
})

test('emoji and marked text', () => {
  expect(render(':smile: :) ==marked==')).toBe('<p>😄 :) <mark>marked</mark></p>')
})

test('a long document comes in parts that make the same whole', () => {
  const text = Array.from({ length: 500 }, (_, i) => `## H${i}\n\n- a\n- b[^1]`).join('\n\n')
  const parts = [...renderParts(`${text}\n\n[^1]: Note`)].map(({ html }) => html)
  expect(parts.length).toBeGreaterThan(1)
  expect(parts[0]).toMatch(/<\/(?:ul|h2)>\n$/)
  expect(parts.join('').match(/<h2>/g)).toHaveLength(500)
  expect(parts.join('')).toContain('class="footnotes"')
})

test('a long document with its own HTML stays whole', () => {
  const text = `<details>\n\n${'Text\n\n'.repeat(500)}</details>`
  expect(renderParts(text).filter(({ preview }) => !preview)).toHaveLength(1)
})

test('begins with the beginning of a long text, unless the rest may change it', () => {
  const text = 'A [word][a] and more.\n\n'.repeat(5000)
  const [preview] = renderParts(text)
  expect(preview!.preview).toBe(true)
  expect(preview!.html.match(/<p>/g)).toHaveLength(100)
  const [shorter] = renderMarkdown(text, { alertTitles, rows: 20 })
  expect(shorter!.html.match(/<p/g)).toHaveLength(20)
  // One long line fills as much as many short ones.
  const [long] = renderParts(`${'word '.repeat(4000)}\n\n`.repeat(3))
  expect(long!.html.match(/<p>/g)).toHaveLength(1)
  for (const end of ['[a]: https://example.com', '[^1]: Source']) {
    const [all] = renderParts(`${text}${end}`)
    expect(all!.preview).toBeUndefined()
  }
})

test('begins with a short version of a long table or list', () => {
  const rows = Array.from({ length: 200 }, (_, i) => i)
  for (const [text, row] of [
    [`# A\n\n| a |\n|---|\n${rows.map((i) => `| ${i} |`).join('\n')}\n\nEnd`, '<tr>'],
    [`# A\n\n${rows.map((i) => `- ${i}\n  - b`).join('\n')}\n\nEnd`, '<li>'],
  ] as const) {
    const [preview, all, ...rest] = renderParts(text)
    expect(preview!.preview).toBe(true)
    expect(preview!.html.split(row).length).toBeLessThan(170)
    expect(preview!.html).toContain('End')
    expect(all!.html.split(row).length).toBeGreaterThan(200)
    expect(rest).toEqual([])
  }
  expect([...renderParts('- a\n- b')]).toHaveLength(1)
})

test('says on which line of the source each part starts', () => {
  const lines = (text: string) =>
    [...renderMarkdown(text, { alertTitles })]
      .flatMap(({ html }) => [...html.matchAll(/<(\w+)[^>]* data-markblink-line="(\d+)"/g)])
      .map(([, name, line]) => `${name} ${line}`)
  expect(lines('# A\n\nb\nc\n\n- d\n- e')).toEqual(['h1 1', 'p 3', 'li 6', 'li 7'])
  // The first line of the code, and not its fence.
  expect(lines('```js\na\n```\n\n    b')).toEqual(['code 2', 'pre 5'])
  expect(lines('> [!NOTE]\n> a\n\n> [!TIP]\n>\n> b')).toEqual(['p 1', 'p 2', 'p 4', 'p 6'])
  expect(lines('a\n\n<hr/>\n\n<div class="b">c</div>')).toEqual(['p 1', 'hr 3', 'div 5'])
  expect(lines('| a |\n|---|\n| b |')).toEqual(['tr 1', 'tr 3'])
})

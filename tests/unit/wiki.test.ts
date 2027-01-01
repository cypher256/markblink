import { expect, test } from 'vitest'
import { findLinks } from '../../src/folder/links'
import { plain } from '../../src/folder/plain'
import { findNamed, readWikiLink } from '../../src/folder/wiki'
import { renderMarkdown } from '../../src/render/markdown'

const TITLES = { note: '', tip: '', important: '', warning: '', caution: '' }
const render = (text: string) =>
  [...renderMarkdown(text, { alertTitles: TITLES })]
    .map(({ html }) => html.replaceAll(/ data-markblink-line="\d+"/g, ''))
    .join('')
const written = (text: string) =>
  [...render(text).matchAll(/<span class="wiki-link">(.*?)<\/span>/g)].map(([, link]) => link)

test('finds wiki links, and keeps them as they are written', () => {
  expect(render('See [[A note]].')).toBe('<p>See <span class="wiki-link">[[A note]]</span>.</p>\n')
  expect(written('[[a_b_c]], [[a|*b*]] and [[#Part]]')).toEqual([
    '[[a_b_c]]',
    '[[a|*b*]]',
    '[[#Part]]',
  ])
  expect(written('| x |\n| - |\n| [[a\\|b]] |')).toEqual(['[[a|b]]'])
  expect(written('[[<img src=x onerror=alert(1)>]]')).toEqual([
    '[[&lt;img src=x onerror=alert(1)&gt;]]',
  ])
})

test('leaves what Markdown reads in another way', () => {
  for (const text of [
    '`[[a]]`',
    '```\n[[a]]\n```',
    '![[a.png]]',
    '[[1]](a.md)',
    '[[1]][x]\n\n[x]: a.md',
    '[[x]]\n\n[x]: a.md',
    '[see [[a]] here](b.md)',
    '[[]]',
    '[[a\nb]]',
  ])
    expect(written(text), text).toEqual([])
  expect(render('[[1]](a.md)')).toContain('<a href="a.md">[1]</a>')
  expect(render('[[x]]\n\n[x]: a.md')).toContain('[<a href="a.md">x</a>]')
})

test('reads the parts of a wiki link', () => {
  expect(readWikiLink('a/Note')).toEqual({ name: 'a/Note', heading: '', shown: 'a/Note' })
  expect(readWikiLink('Note#One#Two')).toEqual({
    name: 'Note',
    heading: 'Two',
    shown: 'Note > One > Two',
  })
  expect(readWikiLink('#Part')).toEqual({ name: '', heading: 'Part', shown: 'Part' })
  expect(readWikiLink('Note#Part', ' it ')).toMatchObject({ name: 'Note', shown: 'it' })
})

test('finds the document that a name stands for', () => {
  const top = 'file:///v/'
  const documents = [
    'b/deep/Log.md',
    'b/Log.md',
    'a/Log.md',
    'Caf%C3%A9.md',
    'v1.2.md',
    '100%25.markdown',
    'a/%E8%A8%88%E7%94%BB.md',
  ].map((path) => top + path)
  const find = (name: string, from = 'b/deep/x.md') =>
    findNamed([name], documents, top, top + from)[0]?.[1].slice(top.length)
  expect(find('Log')).toBe('a/Log.md')
  expect(find('log.MD')).toBe('a/Log.md')
  expect(find('b/Log')).toBe('b/Log.md')
  expect(find('/b/Log')).toBe('b/Log.md')
  expect(find('deep/Log')).toBe('b/deep/Log.md')
  expect(find('./Log')).toBe('b/deep/Log.md')
  expect(find('../Log')).toBe('b/Log.md')
  expect(find('Cafe\u0301')).toBe('Caf%C3%A9.md')
  expect(find('v1.2')).toBe('v1.2.md')
  expect(find('100%')).toBe('100%25.markdown')
  expect(find('計画')).toBe('a/%E8%A8%88%E7%94%BB.md')
  for (const name of [
    'og',
    'x/Log',
    'constructor',
    '../../../Log',
    '../other/Log',
    '../../Log',
    'javascript:alert(1)',
    'file:///v/Log',
  ])
    expect(find(name), name).toBeUndefined()
})

test('lists documents with wiki links to this one', () => {
  const rows = (text: string, target = 'file:///v/a/My%20Note.md') =>
    findLinks('file:///v/x.md', text, target)?.hits.map(({ line, text }) => [line, text])
  expect(rows('One\n\nSee [[My Note|the *note*]] and more.')).toEqual([
    [2, 'See the note and more.'],
  ])
  expect(rows('[[a/my note#Part]]')).toEqual([[0, 'a/my note > Part']])
  expect(
    rows('`[[My Note]]` ![[My Note]] [[Note]] [[b/My Note]] [[file:///v/a/My Note]]'),
  ).toBeUndefined()
  // No letters that are written in only one way.
  const japanese = 'file:///v/%E8%A8%88%E7%94%BB.md'
  expect(rows('[[計画]]', japanese)).toEqual([[0, '計画']])
  expect(rows('[x](%E8%A8%88%E7%94%BB.md)', japanese)).toEqual([[0, 'x']])
  expect(rows('[[a]]', 'file:///v/a.md')).toEqual([[0, 'a']])
  // Markdown reads this one as a link to somewhere else.
  expect(rows('[[My Note]]\n\n[my note]: other.md')).toBeUndefined()
  expect(rows('[[./a/My Note]]')).toEqual([[0, './a/My Note']])
  expect(rows('[[../a/My Note]] [[./My Note]]')).toBeUndefined()
  expect(plain('`[[a|b]]` and [[a|b]]')).toBe('[[a|b]] and b')
})

test('does not take forever with many brackets', () => {
  for (const sign of ['[[', '[[a|', '[[a\\|', '[[[', ']]'])
    expect(written(sign.repeat(20_000)), sign).toEqual([])
})

import { expect, test } from 'vitest'
import { splitFrontMatter } from '../../src/render/frontmatter'

test('splits YAML settings from the body', () => {
  const { frontMatter, body } = splitFrontMatter('---\ntitle: A --- B\ntags: [x]\n---\n# Text\n')
  expect(frontMatter?.data).toEqual({ title: 'A --- B', tags: ['x'] })
  expect(frontMatter?.source).toBe('title: A --- B\ntags: [x]')
  expect(body).toBe('# Text\n')
})

test('splits TOML settings, and files with Windows line ends', () => {
  const { frontMatter, body } = splitFrontMatter('+++\r\ntitle = "A"\r\n+++\r\nText\r\n')
  expect(frontMatter?.data).toEqual({ title: 'A' })
  expect(body).toBe('Text\n')
})

test.each([
  ['horizontal rules', '---\n\nFirst part\n\n---\n\nSecond part\n'],
  ['a heading between rules', '---\n# Title\n---\nText\n'],
  ['settings that never end', '---\ntitle: A\n\nText\n'],
  ['settings that cannot be read', '---\na: [\n---\nText\n'],
  ['settings that are not at the top', 'Text\n\n---\na: 1\n---\n'],
  ['an empty document', ''],
])('keeps the whole text for %s', (_name, text) => {
  expect(splitFrontMatter(text)).toEqual({ frontMatter: null, body: text })
})

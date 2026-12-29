import { expect, test } from 'vitest'
import { isMarkdownPage } from '../../src/detect/detect'

test.each([
  ['file:///a/readme.md', 'text/markdown'],
  ['file:///a/README.MD', 'text/plain'],
  ['file:///a/b%23c.Markdown', 'text/markdown'],
  ['file:///a/readme.md#install', 'text/markdown'],
  ['https://example.com/readme.md?raw=1', 'text/plain'],
  ['https://example.com/api/readme', 'text/markdown'],
  ['https://example.com/api/readme', 'text/x-markdown'],
])('%s as %s is Markdown', (url, contentType) => {
  expect(isMarkdownPage({ url, contentType })).toBe(true)
})

test.each([
  ['file:///a/notes.txt', 'text/plain'],
  ['file:///a/folder.md/', 'text/html'],
  ['https://example.com/readme.md', 'text/html'],
  ['https://example.com/notes.txt', 'text/plain'],
  ['https://example.com/?file=readme.md', 'text/plain'],
])('%s as %s is not', (url, contentType) => {
  expect(isMarkdownPage({ url, contentType })).toBe(false)
})

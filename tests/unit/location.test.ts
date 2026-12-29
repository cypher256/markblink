import { expect, test } from 'vitest'
import { pathOf, stepsTo } from '../../src/view/location'

test('shows the home folder as ~, without the name of the reader', () => {
  expect(pathOf('file:///Users/jane/Documents/a%20b.md#x')).toBe('~/Documents/a b.md')
  expect(pathOf('file:///home/jane/a.md')).toBe('~/a.md')
  expect(pathOf('file:///C:/Users/Jane%20Doe/a.md')).toBe('~/a.md')
  expect(pathOf('file:///Users/jane/')).toBe('~')
  expect(stepsTo('file:///Users/jane/Documents/a.md')).toEqual([
    { name: '~', url: 'file:///Users/jane/' },
    { name: 'Documents', url: 'file:///Users/jane/Documents/' },
    { name: 'a.md', url: 'file:///Users/jane/Documents/a.md' },
  ])
})

test('shows other places in full', () => {
  expect(pathOf('file:///srv/docs/')).toBe('/srv/docs')
  expect(pathOf('file:///')).toBe('/')
  expect(pathOf('file://server/share/a.md')).toBe('//server/share/a.md')
  expect(stepsTo('file://server/share/a.md')[0]!.url).toBe('file://server/share/')
})

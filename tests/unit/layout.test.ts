import { expect, test } from 'vitest'
import { findLayout, keysOf, placesOf } from '../../src/layout'

const all = { theme: 'auto', textWidth: 1012, sidebar: true, sidebarWidth: 300 } as const
const page = 'file:///docs/a/x.md'
const entry = (textWidth: number) => ({ textWidth, sidebar: false, time: 1 })

test('knows the folders around a document, the nearest first', () => {
  expect(placesOf(`${page}#part`)).toEqual([page, 'file:///docs/a/', 'file:///docs/', 'file:///'])
  expect(placesOf('file://server/share/x.md')[0]).toBe('file://server/share/x.md')
  expect(placesOf('https://example.com/x.md?v=1')).toEqual([
    'https://example.com/x.md?v=1',
    'https://example.com/',
  ])
})

test('takes the layout of the document, then of the nearest folder, then of all', () => {
  const [own, folder, parent] = keysOf(page) as [string, string, string]
  const width = (saved: Record<string, ReturnType<typeof entry>>) =>
    findLayout(saved, page, all).layout.textWidth
  expect(width({})).toBe(1012)
  expect(width({ [parent]: entry(1) })).toBe(1)
  expect(width({ [parent]: entry(1), [folder]: entry(2) })).toBe(2)
  expect(width({ [parent]: entry(1), [folder]: entry(2), [own]: entry(3) })).toBe(3)
  expect(findLayout({ [own]: entry(3), [folder]: entry(2) }, page, all)).toMatchObject({
    around: { textWidth: 2 },
    aroundFolder: { textWidth: 1012 },
  })
})

test('takes from around a layout what it was saved without', () => {
  const [own, folder, parent] = keysOf(page) as [string, string, string]
  const dark = { ...entry(2), theme: 'dark' as const }
  expect(findLayout({ [own]: entry(3) }, page, all).layout.theme).toBe('auto')
  const deeper = 'file:///docs/a/b/y.md'
  expect(findLayout({ [folder]: entry(3), [parent]: dark }, deeper, all).layout).toEqual({
    theme: 'dark',
    textWidth: 3,
    sidebar: false,
    sidebarWidth: 300,
  })
  expect(findLayout({ [own]: entry(3), [folder]: dark }, page, all).layout).toEqual({
    theme: 'dark',
    textWidth: 3,
    sidebar: false,
    sidebarWidth: 300,
  })
})

test('does not keep the address itself', () => {
  expect(keysOf(page).join()).not.toMatch(/docs|x\.md/)
})

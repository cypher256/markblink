import { expect, test } from 'vitest'
import { Slugger } from '../../src/view/slug'

test('makes the same ids as GitHub', () => {
  const slugger = new Slugger()
  expect(slugger.slug('Getting Started!')).toBe('getting-started')
  expect(slugger.slug('C++ & C#')).toBe('c--c')
  expect(slugger.slug('snake_case v1.2')).toBe('snake_case-v12')
  expect(slugger.slug('はじめに（重要）')).toBe('はじめに重要')
})

test('numbers repeated headings and avoids ids already in use', () => {
  const slugger = new Slugger()
  slugger.reserve('taken')
  expect(['A', 'A', 'A', 'Taken'].map((text) => slugger.slug(text))).toEqual([
    'a',
    'a-1',
    'a-2',
    'taken-1',
  ])
})

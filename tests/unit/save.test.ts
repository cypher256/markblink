import { expect, test } from 'vitest'
import { asDownload } from '../../src/background/save'

test('gives a file any name', () => {
  expect(asDownload("Jane's plan (2)*; 計画.html")).toBe(
    "attachment; filename*=UTF-8''Jane%27s%20plan%20%282%29%2A%3B%20%E8%A8%88%E7%94%BB.html",
  )
})

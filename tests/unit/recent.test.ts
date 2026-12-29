import { expect, test } from 'vitest'
import { arrange } from '../../src/recent/store'

const file = (time: number, pinned = false) => ({ url: `file:///${time}`, title: '', time, pinned })

test('keeps pinned files on top and never drops them', () => {
  const files = [
    file(1, true),
    ...Array.from({ length: 40 }, (_, i) => file(i + 2)),
    file(99, true),
  ]
  const times = arrange(files).map(({ time }) => time)
  expect(times.slice(0, 4)).toEqual([99, 1, 41, 40])
  expect(times).toHaveLength(32)
})

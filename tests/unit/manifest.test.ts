import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import packageJson from '../../package.json' with { type: 'json' }
// @ts-expect-error The scripts have no types.
import { nameVersion } from '../../scripts/version.mjs'
import manifest from '../../static/manifest.json' with { type: 'json' }

test('every icon has the size that the manifest says', () => {
  for (const [size, path] of Object.entries({
    ...manifest.icons,
    ...manifest.action.default_icon,
  })) {
    const png = readFileSync(`static/${path}`)
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([Number(size), Number(size)])
  }
})

test('the version is a moment, so that a later one is higher', () => {
  expect(manifest.version).toBe(packageJson.version)
  const [year, day, minute] = manifest.version.split('.').map(Number) as [number, number, number]
  const two = (part: number) => [Math.floor(part / 100), part % 100] as const
  const [month, date] = two(day)
  expect(nameVersion(new Date(year, month - 1, date, ...two(minute)))).toBe(manifest.version)
  expect(nameVersion(new Date(2027, 0, 5, 0, 7))).toBe('2027.105.7')
})

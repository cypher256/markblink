import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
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

import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const css = readFileSync('src/colors.css', 'utf8')
const colorsIn = (selector: string) => {
  const start = css.indexOf(selector)
  expect(start, selector).toBeGreaterThan(0)
  const block = css.slice(start, css.indexOf('}', start))
  return [...block.matchAll(/--([\w-]+): (?:light-dark\((#\w{6}), (#\w{6})\)|(#\w{6}));/g)]
}
const base = colorsIn('.look-choice [data-theme] {')
const own = (theme: string) =>
  Object.fromEntries(
    colorsIn(`.look-choice [data-theme='${theme}'] {`).map(([, name, , , color]) => [name, color!]),
  )

const themes: Record<string, Record<string, string>> = {
  light: Object.fromEntries(base.map(([, name, light]) => [name, light!])),
  dark: Object.fromEntries(base.map(([, name, , dark]) => [name, dark!])),
  sepia: own('sepia'),
  dim: own('dim'),
  warm: own('warm'),
}

function luminance(color: string): number {
  const [red, green, blue] = [1, 3, 5].map((at) => {
    const part = parseInt(color.slice(at, at + 2), 16) / 255
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!
}

function contrast(one: string, other: string): number {
  const [dark, light] = [luminance(one), luminance(other)].toSorted((a, b) => a - b)
  return (light! + 0.05) / (dark! + 0.05)
}

const BEHIND = ['background', 'surface', 'mark', 'change', 'gone', 'added']

test.each(Object.entries(themes))('%s has all colors, and its words can be read', (_, colors) => {
  expect(Object.keys(colors)).toEqual(Object.keys(themes.light!))
  const low: string[] = []
  const check = (name: string, behind: string) => {
    if (contrast(colors[name]!, colors[behind]!) < 4.5) low.push(`${name} on ${behind}`)
  }
  for (const behind of BEHIND) check('text', behind)
  for (const name of Object.keys(colors))
    if (![...BEHIND, 'border'].includes(name))
      for (const behind of ['background', 'surface']) check(name, behind)
  expect(low).toEqual([])
})

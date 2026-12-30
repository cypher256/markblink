import { afterEach, expect, test, vi } from 'vitest'
import {
  findLayout,
  keysOf,
  type Layout,
  placesOf,
  saveForAll,
  saveForFolder,
  saveForPage,
} from '../../src/layout'

const all = { theme: 'auto', textWidth: 1012, sidebar: true } as const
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
  })
  expect(findLayout({ [own]: entry(3), [folder]: dark }, page, all).layout).toEqual({
    theme: 'dark',
    textWidth: 3,
    sidebar: false,
  })
})

test('does not keep the address itself', () => {
  expect(keysOf(page).join()).not.toMatch(/docs|x\.md/)
})

afterEach(() => vi.unstubAllGlobals())

/** Storage in memory, and a clock that never gives the same time twice. */
function fakeChrome() {
  const local: Record<string, never> = {}
  let settings: Layout = all
  let time = 0
  vi.spyOn(Date, 'now').mockImplementation(() => ++time)
  vi.stubGlobal('chrome', {
    extension: { inIncognitoContext: false },
    storage: {
      local: {
        get: async () => ({ ...local }),
        set: async (entries: object) => void Object.assign(local, entries),
        remove: async (keys: string | string[]) => {
          for (const key of [keys].flat()) delete local[key]
        },
      },
      sync: { set: async (changes: object) => void (settings = { ...settings, ...changes }) },
    },
  })
  return { local, find: (address: string) => findLayout(local, address, settings) }
}

test('what was chosen last counts, whatever came before', async () => {
  const files = ['file:///docs/a/x.md', 'file:///docs/a/b/y.md', 'file:///z.md']
  const folderOf = (file: string) => file.slice(0, file.lastIndexOf('/') + 1)
  type Kept = ReturnType<typeof fakeChrome>
  type Shown = Record<string, Layout>
  /** What a reader does, and what every file must then look like. */
  const actions = files.flatMap((file) => [
    ...[{ theme: 'dark' } as const, { textWidth: 700 }, { textWidth: 1012 }].map((change) => ({
      name: `${JSON.stringify(change)} in ${file}`,
      run: async ({ find }: Kept) => {
        const { layout, around } = find(file)
        await saveForPage(file, { ...layout, ...change }, around)
      },
      expected: (shown: Shown): Shown => ({ ...shown, [file]: { ...shown[file]!, ...change } }),
    })),
    {
      name: `folder of ${file}`,
      run: ({ find }: Kept) => saveForFolder(folderOf(file), find(file).layout),
      expected: (shown: Shown): Shown =>
        Object.fromEntries(
          files.map((x) => [x, x.startsWith(folderOf(file)) ? shown[file]! : shown[x]!]),
        ),
    },
    {
      name: `all from ${file}`,
      run: ({ find }: Kept) => saveForAll(find(file).layout),
      expected: (shown: Shown): Shown => Object.fromEntries(files.map((x) => [x, shown[file]!])),
    },
  ])
  const steps = 4
  let checked = 0
  for (let number = 0; number < actions.length ** steps; number++) {
    const kept = fakeChrome()
    let shown: Shown = Object.fromEntries(files.map((file) => [file, all]))
    const done: string[] = []
    for (let step = 0, rest = number; step < steps; step++) {
      const action = actions[rest % actions.length]!
      rest = Math.floor(rest / actions.length)
      await action.run(kept)
      shown = action.expected(shown)
      done.push(action.name)
    }
    for (const file of files) {
      const { layout } = kept.find(file)
      // Comparing the text is much faster than a matcher for each of so many.
      if (JSON.stringify(layout) !== JSON.stringify(shown[file]))
        expect(layout, `${file} after ${done.join(', ')}`).toEqual(shown[file])
      checked++
    }
  }
  expect(checked).toBe(15 ** 4 * 3)
}, 60_000)

test('keeps only what was changed, so that the rest follows a later choice', async () => {
  const { local, find } = fakeChrome()
  const { layout, around } = find(page)
  await saveForPage(page, { ...layout, theme: 'dark' }, around)
  expect(Object.values(local)).toEqual([{ theme: 'dark', time: 1 }])
  expect(findLayout(local, page, { ...all, textWidth: 900 }).layout).toEqual({
    ...all,
    theme: 'dark',
    textWidth: 900,
  })
})

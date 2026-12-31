import { afterEach, expect, test, vi } from 'vitest'
import type { TabLook } from '../../src/folder/tree-state'
import {
  findSettings,
  forgetOldLayouts,
  keysOf,
  type Layout,
  layoutOf,
  placesOf,
  readLayout,
  saveForAll,
  saveLayout,
} from '../../src/layout'
import { DEFAULTS, type Settings } from '../../src/settings'

const page = 'file:///work/one/docs/x.md'

test('knows the folders around a document, the nearest first', () => {
  expect(placesOf(`${page}#part`)).toEqual([
    page,
    'file:///work/one/docs/',
    'file:///work/one/',
    'file:///work/',
    'file:///',
  ])
  expect(placesOf('file://server/share/x.md')[0]).toBe('file://server/share/x.md')
  expect(placesOf('https://example.com/x.md?v=1')).toEqual([
    'https://example.com/x.md?v=1',
    'https://example.com/',
  ])
})

test('does not keep the address itself', () => {
  expect(keysOf(page).join()).not.toMatch(/docs|x\.md/)
})

afterEach(() => vi.unstubAllGlobals())

/** Storage in memory, and a clock that never gives the same time twice. */
function fakeChrome(local: Record<string, unknown> = {}) {
  let all: Settings = DEFAULTS
  let time = 0
  const now = () => ++time
  vi.spyOn(Date, 'now').mockImplementation(now)
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: async (keys: string[] | null) =>
          Object.fromEntries(Object.entries(local).filter(([key]) => !keys || keys.includes(key))),
        set: async (entries: object) => void Object.assign(local, entries),
        remove: async (keys: string[]) => {
          for (const key of keys) delete local[key]
        },
      },
      sync: { set: async (changes: object) => void (all = { ...all, ...changes }) },
    },
  })
  const find = async (address: string, tab?: TabLook) =>
    findSettings(all, await readLayout(address), tab)
  return { local, now, find }
}

const dark = { ...layoutOf(DEFAULTS), theme: 'dark', textWidth: 700 } as const

test('a project has one layout for all of its documents', async () => {
  const { find, now } = fakeChrome()
  await saveLayout('file:///work/one/', { ...dark, sidebar: false, sidebarWidth: 400 }, now())
  for (const name of ['top.md', 'docs/x.md', 'docs/deep/y.md'])
    expect(await find(`file:///work/one/${name}`)).toEqual({
      ...DEFAULTS,
      ...dark,
      sidebar: false,
      sidebarWidth: 400,
    })
  expect(await find('file:///work/two/z.md')).toEqual(DEFAULTS)
  expect(await find('file:///work/z.md')).toEqual(DEFAULTS)
})

test('a project in another one has its own layout', async () => {
  const { find, now } = fakeChrome()
  await saveLayout('file:///work/one/docs/', dark, now())
  await saveLayout('file:///work/one/', { ...dark, textWidth: 900 }, now())
  expect(await find(page)).toMatchObject({ textWidth: 700 })
})

test('what was chosen in a home folder does not count for the projects there', async () => {
  const { find, now } = fakeChrome()
  await saveLayout('file:///Users/me/', dark, now())
  expect(await find('file:///Users/me/notes.md')).toMatchObject({ theme: 'dark' })
  expect(await find('file:///Users/me/project/x.md')).toEqual(DEFAULTS)
})

test('what was chosen last counts, for a project or for all, but each sidebar keeps its width', async () => {
  const projects = ['file:///work/one/', 'file:///work/two/']
  type Shown = Record<string, Layout>
  type Kept = ReturnType<typeof fakeChrome>
  /** What a reader does in a new tab, and what each project must then look like. */
  const actions = projects.flatMap((project) => [
    ...[
      { theme: 'dark' } as const,
      { theme: 'auto' } as const,
      { textWidth: 700 },
      { sidebar: false },
      { sidebarWidth: 400 },
    ].map((change) => ({
      name: `${JSON.stringify(change)} in ${project}`,
      run: async ({ find, now }: Kept) =>
        saveLayout(project, { ...(await find(`${project}x.md`)), ...change }, now()),
      expected: (shown: Shown): Shown => ({
        ...shown,
        [project]: { ...shown[project]!, ...change },
      }),
    })),
    {
      name: `all as in ${project}`,
      run: async ({ find }: Kept) => saveForAll(await find(`${project}x.md`)),
      expected: (shown: Shown): Shown =>
        Object.fromEntries(
          projects.map((other) => {
            const { sidebarWidth } = shown[other]!
            return [other, { ...shown[project]!, sidebarWidth }]
          }),
        ),
    },
  ])
  const steps = 4
  let checked = 0
  for (let number = 0; number < actions.length ** steps; number++) {
    const kept = fakeChrome()
    let shown: Shown = Object.fromEntries(projects.map((one) => [one, layoutOf(DEFAULTS)]))
    const done: string[] = []
    for (let step = 0, rest = number; step < steps; step++) {
      const action = actions[rest % actions.length]!
      rest = Math.floor(rest / actions.length)
      await action.run(kept)
      shown = action.expected(shown)
      done.push(action.name)
    }
    for (const project of projects) {
      const layout = layoutOf(await kept.find(`${project}x.md`))
      // Comparing the text is much faster than a matcher for each of so many.
      if (JSON.stringify(layout) !== JSON.stringify(shown[project]))
        expect(layout, `${project} after ${done.join(', ')}`).toEqual(shown[project])
      checked++
    }
  }
  expect(checked).toBe(12 ** 4 * 2)
}, 60_000)

test('a tab stays as it is in a tree with more than one project', async () => {
  const { find, now } = fakeChrome()
  await saveLayout('file:///work/two/', { ...dark, sidebar: false, sidebarWidth: 500 }, now())
  const settings = { ...DEFAULTS, theme: 'light', textWidth: 800, sidebarWidth: 350 } as const
  const tab = { place: 'file:///work/', time: now(), settings }
  expect(await find(page, tab)).toEqual(settings)
  expect(await find('file:///work/two/z.md', tab)).toEqual(settings)

  // Chosen in another tab since then. The sidebar of this one stays.
  await saveLayout('file:///work/two/', { ...dark, sidebar: false }, now())
  expect(await find('file:///work/two/z.md', tab)).toEqual({
    ...settings,
    ...{ ...dark, sidebarWidth: 350 },
  })
  expect(await find(page, tab)).toEqual(settings)
  await saveForAll({ ...dark, textWidth: 900, sidebar: false })
  expect(await find(page, tab)).toMatchObject({
    theme: 'dark',
    textWidth: 900,
    sidebar: true,
    sidebarWidth: 350,
  })
})

test('what a tab remembers without a time does not hide what was chosen', async () => {
  const { find, now } = fakeChrome()
  await saveLayout('file:///work/one/', dark, now())
  const tab = { place: 'file:///work/', time: 'x' as never, settings: DEFAULTS }
  expect(await find(page, tab)).toMatchObject({ theme: 'dark', textWidth: 700 })
})

test('forgets the oldest projects, and what older versions have left', async () => {
  const projects = Array.from({ length: 502 }, (_, i) => [`project:${i}`, { time: i }])
  const { local } = fakeChrome({
    css: 'h1 {}',
    'layout:a': { theme: 'dark', time: 9999 },
    'sidebar:a': { width: 400, time: 9999 },
    ...Object.fromEntries(projects),
  })
  await forgetOldLayouts()
  expect(Object.keys(local)).toHaveLength(501)
  expect(local).toMatchObject({ css: 'h1 {}', 'project:2': { time: 2 } })
  expect(local).not.toHaveProperty('project:1')
})

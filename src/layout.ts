import type { TabLook } from './folder/tree-state'
import { isTooHigh } from './folder/home'
import { saveSettings, type Settings } from './settings'

/** How all documents of a project are shown. */
export type Layout = Pick<Settings, 'theme' | 'textWidth' | 'sidebar' | 'sidebarWidth'>

/** What a project had when the reader last changed any of it. */
export type SavedLayout = Layout & { time: number }

const PREFIX = 'project:'
/** Up to version 1.0.0, each document and folder had a layout, and a project only a width. */
const OLD_PREFIXES = ['layout:', 'sidebar:']
const LIMIT = 500

export const layoutOf = ({ theme, textWidth, sidebar, sidebarWidth }: Layout): Layout => ({
  theme,
  textWidth,
  sidebar,
  sidebarWidth,
})

/** The keys for the folder of a document and those around it, the nearest first. */
export function keysOf(address: string): string[] {
  const [, folder, ...above] = placesOf(address)
  // What was chosen for a document right in a home folder must not count for the projects there.
  const places = [folder!, ...above.filter((place) => !isTooHigh(place))]
  return places.map((place) => PREFIX + codeOf(place))
}

/** What the project of a document has. Nobody knows yet where it starts, so the nearest counts. */
export async function readLayout(address: string): Promise<SavedLayout | undefined> {
  const keys = keysOf(address)
  const saved = await chrome.storage.local.get<Record<string, SavedLayout>>(keys)
  return keys.map((key) => saved[key]).find((layout) => layout !== undefined)
}

/**
 * Everything looks the same while a tab shows the same tree, whichever projects are in it. Only a
 * theme or a text width that was chosen in another tab since then is newer. The sidebar of an open
 * tab changes only in that tab.
 */
export function findSettings(all: Settings, project?: SavedLayout, tab?: TabLook): Settings {
  const { theme, textWidth, sidebar } = project && project.time > all.layoutTime ? project : all
  const { sidebarWidth } = project ?? all
  const found = { ...all, theme, textWidth, sidebar, sidebarWidth }
  if (!tab) return found
  // Another local page may have written a time that is none, which must not count for ever.
  const isCurrent = tab.time >= Math.max(project?.time ?? 0, all.layoutTime)
  return { ...found, ...layoutOf(tab.settings), ...(!isCurrent && { theme, textWidth }) }
}

export async function saveLayout(project: string, layout: Layout, time: number): Promise<void> {
  await chrome.storage.local.set({ [PREFIX + codeOf(project)]: { ...layoutOf(layout), time } })
}

/** Each project follows this until something is chosen there. Its sidebar stays as wide as it is. */
export const saveForAll = ({ theme, textWidth, sidebar }: Layout) =>
  saveSettings({ theme, textWidth, sidebar, layoutTime: Date.now() })

/** Forgets the projects that were changed the longest ago, and what older versions have left. */
export async function forgetOldLayouts(): Promise<void> {
  const saved = Object.entries(await chrome.storage.local.get<Record<string, SavedLayout>>(null))
  const projects = saved
    .filter(([key]) => key.startsWith(PREFIX))
    .toSorted(([, a], [, b]) => b.time - a.time)
  const old = saved.filter(([key]) => OLD_PREFIXES.some((prefix) => key.startsWith(prefix)))
  const keys = [...projects.slice(LIMIT), ...old].map(([key]) => key)
  if (keys.length > 0) await chrome.storage.local.remove(keys)
}

/** The address of a document and of the folders around it, the nearest first. */
export function placesOf(address: string): string[] {
  const { origin, protocol, host, pathname, search } = new URL(address)
  const start = protocol === 'file:' ? `file://${host}` : origin
  const places = [start + pathname + search]
  for (let end = pathname.lastIndexOf('/'); end >= 0; end = pathname.lastIndexOf('/', end - 1)) {
    places.push(start + pathname.slice(0, end + 1))
    if (end === 0) break
  }
  return places
}

/**
 * A short code stands for an address, so that what is saved is not a list of what was read.
 * This is the public-domain hash cyrb53. It works at once, and also where `crypto.subtle` is missing.
 */
export function codeOf(text: string): string {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

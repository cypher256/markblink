import { saveSettings, type Settings } from './settings'

/** What suits one document but not the next, so each document keeps its own. */
export type Layout = Pick<Settings, 'theme' | 'textWidth' | 'sidebar' | 'sidebarWidth'>

/** Version 0.1.0 saved no theme, and one width of the sidebar for all documents. */
type Entry = Partial<Layout> & { time: number }

export interface FoundLayout {
  layout: Layout
  /** What the document would look like without a layout of its own. */
  around: Layout
  /** What its folder would look like without a layout of its own. */
  aroundFolder: Layout
}

/**
 * Each layout has a key of its own, so that a page can save one at the last moment, without first
 * reading the others.
 */
const PREFIX = 'layout:'
const LIMIT = 500

export const layoutOf = ({ theme, textWidth, sidebar, sidebarWidth }: Layout): Layout => ({
  theme,
  textWidth,
  sidebar,
  sidebarWidth,
})
const isSame = (a: Layout, b: Layout) =>
  a.theme === b.theme &&
  a.textWidth === b.textWidth &&
  a.sidebar === b.sidebar &&
  a.sidebarWidth === b.sidebarWidth

/** The keys for a document and the folders around it, the nearest first. */
export const keysOf = (address: string) => placesOf(address).map((place) => PREFIX + codeOf(place))

export const readLayouts = (address: string) =>
  chrome.storage.local.get(keysOf(address)) as Promise<Record<string, Entry>>

/** The layout of the document itself, else of the nearest folder that has one, else of all. */
export function findLayout(
  saved: Record<string, Entry>,
  address: string,
  all: Layout,
): FoundLayout {
  const entries = keysOf(address).map((key) => saved[key])
  /** Laid over each other from the outside in, so that what one lacks comes from around it. */
  const from = (start: number) =>
    layoutOf(Object.assign({}, all, ...entries.slice(start).toReversed()))
  return { layout: from(0), around: from(1), aroundFolder: from(2) }
}

/** A document that looks like the ones around it needs nothing of its own, and follows them. */
export async function saveForPage(address: string, layout: Layout, around: Layout): Promise<void> {
  // Nothing about single documents or folders is kept from an Incognito window.
  if (chrome.extension.inIncognitoContext) return
  const [page] = keysOf(address)
  if (isSame(layout, around)) await chrome.storage.local.remove(page!)
  else await chrome.storage.local.set({ [page!]: { ...layout, time: Date.now() } })
}

/** The same for a folder, whose documents then follow what is around the folder. */
export async function saveForFolder(
  address: string,
  layout: Layout,
  aroundFolder: Layout,
): Promise<void> {
  if (chrome.extension.inIncognitoContext) return
  const [page, folder] = keysOf(address)
  if (isSame(layout, aroundFolder)) await chrome.storage.local.remove([page!, folder!])
  else {
    await chrome.storage.local.set({ [folder!]: { ...layout, time: Date.now() } })
    await chrome.storage.local.remove(page!)
  }
}

export const saveForAll = (layout: Layout) => saveSettings(layoutOf(layout))

/** Forgets the layouts that were changed the longest ago. */
export async function forgetOldLayouts(): Promise<void> {
  const saved = Object.entries(await chrome.storage.local.get<Record<string, Entry>>(null))
  const old = saved
    .filter(([key]) => key.startsWith(PREFIX))
    .toSorted(([, a], [, b]) => b.time - a.time)
    .slice(LIMIT)
  if (old.length > 0) await chrome.storage.local.remove(old.map(([key]) => key))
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
 * A short code stands for an address, so that the saved layouts are not a list of what was read.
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

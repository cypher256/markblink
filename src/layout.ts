import { isTooHigh } from './folder/home'
import { saveSettings, type Settings } from './settings'

/** What suits one document but not the next, so each document keeps its own. */
export type Layout = Pick<Settings, 'theme' | 'textWidth' | 'sidebar'>

/** Only what was chosen. The rest comes from around it. */
type Entry = Partial<Layout> & { time: number }

export interface FoundLayout {
  layout: Layout
  /** What the document would look like without a layout of its own. */
  around: Layout
}

/**
 * Each layout has a key of its own, so that a page can save one at the last moment, without first
 * reading the others.
 */
const PREFIX = 'layout:'
const WIDTH = 'sidebar:'
const LIMIT = 500

export const layoutOf = ({ theme, textWidth, sidebar }: Layout): Layout => ({
  theme,
  textWidth,
  sidebar,
})
/** The keys for a document and the folders around it, the nearest first. */
export const keysOf = (address: string) => placesOf(address).map((place) => PREFIX + codeOf(place))

export const readLayouts = (address: string) =>
  chrome.storage.local.get(keysOf(address)) as Promise<Record<string, Entry>>

/**
 * The layout of the document itself, else of the nearest folder that has one, else of all. What was
 * chosen for a folder counts for all that is in it, and only what was chosen later differs.
 */
export function findLayout(
  saved: Record<string, Entry>,
  address: string,
  all: Layout,
): FoundLayout {
  const [own, ...folders] = keysOf(address).map((key) => saved[key])
  const found = { ...all, time: 0 }
  const add = (entry?: Entry) => {
    if (entry && entry.time >= found.time) Object.assign(found, entry)
  }
  folders.toReversed().forEach(add)
  const around = layoutOf(found)
  add(own)
  return { layout: layoutOf(found), around }
}

/** Saves what differs from around the document, which it follows in everything else. */
export async function saveForPage(address: string, layout: Layout, around: Layout): Promise<void> {
  // Nothing about single documents or folders is kept from an Incognito window.
  if (chrome.extension.inIncognitoContext) return
  const [page] = keysOf(address)
  const own = Object.entries(layout).filter(
    ([name, value]) => around[name as keyof Layout] !== value,
  )
  if (own.length === 0) await chrome.storage.local.remove(page!)
  else await chrome.storage.local.set({ [page!]: { ...Object.fromEntries(own), time: Date.now() } })
}

/** All that is in the folder follows it from now on, also what had a layout of its own. */
export async function saveForFolder(folder: string, layout: Layout): Promise<void> {
  if (chrome.extension.inIncognitoContext) return
  await chrome.storage.local.set({ [PREFIX + codeOf(folder)]: { ...layout, time: Date.now() } })
}

/**
 * The width that the sidebar last had for a project, for the next tab that opens one of its
 * documents. The tab does not know yet where the project starts, so it takes the nearest.
 */
export async function readSidebarWidth(address: string): Promise<number | undefined> {
  const [, folder, ...above] = placesOf(address)
  // What was chosen for a document right in a home folder must not count for the projects there.
  const places = [folder!, ...above.filter((place) => !isTooHigh(place))]
  const keys = places.map((place) => WIDTH + codeOf(place))
  const saved = await chrome.storage.local.get<Record<string, { width: number }>>(keys)
  return keys.map((key) => saved[key]?.width).find((width) => width !== undefined)
}

export async function saveSidebarWidth(project: string, width: number): Promise<void> {
  await chrome.storage.local.set({ [WIDTH + codeOf(project)]: { width, time: Date.now() } })
}

/** All documents follow this from now on, so no document or folder keeps a layout of its own. */
export async function saveForAll(layout: Layout): Promise<void> {
  await saveSettings(layoutOf(layout))
  const saved = Object.keys(await chrome.storage.local.get(null))
  await chrome.storage.local.remove(saved.filter((key) => key.startsWith(PREFIX)))
}

/** Forgets the layouts and widths that were changed the longest ago. */
export async function forgetOldLayouts(): Promise<void> {
  const saved = Object.entries(await chrome.storage.local.get<Record<string, Entry>>(null))
  const old = saved
    .filter(([key]) => key.startsWith(PREFIX) || key.startsWith(WIDTH))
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

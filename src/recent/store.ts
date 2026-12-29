import { readSettings } from '../settings'

export interface RecentFile {
  url: string
  title: string
  /** When it was last opened. */
  time: number
  pinned: boolean
}

const KEY = 'recent'
/** Pinned files are kept on top of these. */
const LIMIT = 30

/** Pinned files first, then the ones opened last. Stays on this computer. */
export async function readRecent(): Promise<RecentFile[]> {
  const { [KEY]: files = [] } = await chrome.storage.local.get(KEY)
  return files as RecentFile[]
}

/** Changes of the list wait for each other, so that none is lost. */
export function changeRecent(change: (files: RecentFile[]) => RecentFile[]): Promise<void> {
  return navigator.locks.request(KEY, async () => {
    await chrome.storage.local.set({ [KEY]: arrange(change(await readRecent())) })
  })
}

export function arrange(files: RecentFile[]): RecentFile[] {
  const byTime = files.toSorted((a, b) => b.time - a.time)
  return [
    ...byTime.filter(({ pinned }) => pinned),
    ...byTime.filter(({ pinned }) => !pinned).slice(0, LIMIT),
  ]
}

export async function rememberOpened(address: string, title: string): Promise<void> {
  if (!(await readSettings()).recent) return
  const url = address.split('#', 1)[0]!
  await changeRecent((files) => {
    const pinned = files.some((file) => file.url === url && file.pinned)
    return [...files.filter((file) => file.url !== url), { url, title, time: Date.now(), pinned }]
  })
}

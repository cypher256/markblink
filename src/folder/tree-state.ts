import type { Settings } from '../settings'
import { keepForTab } from '../tab-memory'
import type { FolderList } from './list'

/** Kept for the tab, so that the tree looks the same after opening the next document. */
export interface State {
  root?: string
  open: string[]
  filter: string
  scroll: number
  /** The document that the reader has opened from what was found. */
  goal?: string
  /** What the tree was drawn from, so that the next page has it at once. */
  lists?: [folder: string, list: FolderList][]
  /** The documents in it that have changed since the reader read them, and when they did. */
  changed?: [href: string, time: number][]
  /** The same for what was found. */
  drawn?: string
}

/** Longer than this, lists take too long to keep. The tree then appears a moment later. */
const LIMIT = 1_000_000

const KEY = 'markblink-tree'

/**
 * Scripts of other local pages in the tab may write there, too. So take only what has the right
 * type, and what is used as an address must be checked where it is used.
 */
export function readState(): State {
  const state: State = { open: [], filter: '', scroll: 0 }
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Partial<State>
    for (const name of ['root', 'filter', 'goal', 'drawn'] as const)
      if (typeof saved[name] === 'string') state[name] = saved[name]
    if (typeof saved.scroll === 'number') state.scroll = saved.scroll
    if (Array.isArray(saved.open)) state.open = saved.open.map(String)
    if (Array.isArray(saved.lists)) state.lists = saved.lists
    state.changed = saved.changed?.map(([href, time]) => [
      new URL(href).href,
      new Date(time).getTime() || 0,
    ])
  } catch {
    // The tree starts anew.
  }
  return state
}

export function writeState(state: State): void {
  try {
    let text = JSON.stringify(state)
    if (text.length > LIMIT) {
      delete state.lists
      delete state.drawn
      delete state.changed
      text = JSON.stringify(state)
    }
    // The lists are only there to be quick.
    keepForTab(
      KEY,
      text,
      JSON.stringify({ ...state, lists: undefined, changed: undefined, drawn: undefined }),
    )
  } catch {
    // The page may not store anything. The tree then starts anew.
  }
}

/** Whether the tree of the tab, which may start at any folder, has the document in it. */
export const isInTree = (address: string, { root }: { root?: string } = readState()): boolean =>
  root !== undefined && root.endsWith('/') && address.startsWith(root)

const SIDEBAR = 'markblink-sidebar'

/** What the sidebar of a tab was like, and the folder where that counts. */
export interface TabSidebar {
  width: number
  open: boolean
  place: string
  /** What the page looked like, for the moment until the settings are read. */
  settings: Settings
}

/** The sidebar stays as it is while the tab shows the same tree. */
export function readTabSidebar(address: string): TabSidebar | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SIDEBAR)!) as TabSidebar
    const isWhole = typeof saved.width === 'number' && typeof saved.open === 'boolean'
    return isWhole && isInTree(address, { root: saved.place }) ? saved : undefined
  } catch {
    return undefined
  }
}

export function keepTabSidebar(sidebar: TabSidebar): void {
  try {
    keepForTab(SIDEBAR, JSON.stringify(sidebar))
  } catch {
    // The page may not store anything. The next one then has the width of its project.
  }
}

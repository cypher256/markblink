import { DEFAULTS, type Settings } from '../settings'
import { keepForTab } from '../tab-memory'
import type { Changed } from '../messages'
import type { FolderList } from './list'

/** Kept for the tab, so that the tree looks the same after opening the next document. */
export interface State {
  root?: string
  open: string[]
  filter: string
  /** The filter tells capital letters from small ones. */
  matchCase: boolean
  scroll: number
  /** The document that the reader has opened from what was found. */
  goal?: string
  /** What the tree was drawn from, so that the next page has it at once. */
  lists?: [folder: string, list: FolderList][]
  /** The documents in it that the reader does not know as they are. */
  changed?: Changed[]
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
  const state: State = { open: [], filter: '', matchCase: false, scroll: 0 }
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Partial<State>
    for (const name of ['root', 'filter', 'goal', 'drawn'] as const)
      if (typeof saved[name] === 'string') state[name] = saved[name]
    state.matchCase = saved.matchCase === true
    if (typeof saved.scroll === 'number') state.scroll = saved.scroll
    if (Array.isArray(saved.open)) state.open = saved.open.map(String)
    if (Array.isArray(saved.lists)) state.lists = saved.lists
    state.changed = saved.changed?.map(([href, time, isNew]) => [
      new URL(href).href,
      new Date(time).getTime() || 0,
      isNew === true,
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

const LOOK = 'markblink-look'

/** What the page before in this tab looked like, and the folder where that counts. */
export interface TabLook {
  place: string
  /** The tab knows what was chosen elsewhere until then. */
  time: number
  settings: Settings
}

/** Everything looks the same while the tab shows the same tree. */
export function readTabLook(address: string): TabLook | undefined {
  try {
    const { place, time, settings } = JSON.parse(sessionStorage.getItem(LOOK)!) as TabLook
    if (!isInTree(address, { root: place })) return undefined
    const known = Object.entries(settings).filter(
      ([name, value]) => typeof value === typeof DEFAULTS[name as keyof Settings],
    )
    return { place, time, settings: { ...DEFAULTS, ...Object.fromEntries(known) } }
  } catch {
    return undefined
  }
}

export function keepTabLook(look: TabLook): void {
  try {
    keepForTab(LOOK, JSON.stringify(look))
  } catch {
    // The page may not store anything. The next one then looks as its project does.
  }
}

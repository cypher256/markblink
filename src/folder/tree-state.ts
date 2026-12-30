/** Kept for the tab, so that the tree looks the same after opening the next document. */
export interface State {
  root?: string
  open: string[]
  filter: string
  scroll: number
  /** The document that the reader has opened from what was found. */
  goal?: string
}
const KEY = 'markblink-tree'

export function readState(): State {
  const first: State = { open: [], filter: '', scroll: 0 }
  try {
    return { ...first, ...(JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Partial<State>) }
  } catch {
    return first
  }
}

export function writeState(state: State): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // The page may not store anything. The tree then starts anew.
  }
}

/** Whether the tree of the tab, which may start at any folder, has the document in it. */
export const isInTree = (address: string, { root } = readState()): boolean =>
  root !== undefined && address.startsWith(root)

const WIDTH = 'markblink-sidebar-width'

/** The width of the sidebar stays as it is while the tab shows the same tree. */
export function readTabWidth(address: string): number | undefined {
  try {
    const [width, place] = JSON.parse(sessionStorage.getItem(WIDTH)!) as [number, string]
    return address.startsWith(place) ? width : undefined
  } catch {
    return undefined
  }
}

export function keepTabWidth(width: number, place: string): void {
  try {
    sessionStorage.setItem(WIDTH, JSON.stringify([width, place]))
  } catch {
    // The page may not store anything. The next one then has the width of its project.
  }
}

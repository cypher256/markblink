export type Theme = 'auto' | 'light' | 'sepia' | 'dark' | 'dim' | 'warm'
export type Font = 'sans' | 'serif' | 'mono'
export type Lines = 'show' | 'hide'
/** In the text itself, or with the old version above the new one, or beside it. */
export type ChangesAs = 'text' | 'inline' | 'side'
export type SidebarTab = 'outline' | 'folder' | 'recent'

export interface Settings {
  theme: Theme
  font: Font
  /** Whether the lines of the source are numbered beside the text. */
  lines: Lines
  /** The most the text may take of a wide window, in pixels. */
  textWidth: number
  sidebar: boolean
  /** In pixels. */
  sidebarWidth: number
  tab: SidebarTab
  /** Whether the list of links to the document is open. */
  backlinks: boolean
  /** How changes are shown when a document is opened that has some. */
  changesAs: ChangesAs
  /** When the reader chose a layout for all projects, which replaces what they had before. */
  layoutTime: number
  /** Whether opened documents are kept in the list of recent files. Only the reader turns it on. */
  recent: boolean
}

/** Everything a reader can set, with its first value. Follows the reader to other computers. */
export const DEFAULTS: Settings = {
  theme: 'auto',
  font: 'sans',
  lines: 'show',
  textWidth: 1012,
  sidebar: true,
  sidebarWidth: 320,
  tab: 'outline',
  backlinks: false,
  changesAs: 'text',
  layoutTime: 0,
  recent: false,
}

export const LIMITS = {
  textWidth: { min: 480, max: 1760, step: 4 },
  sidebarWidth: { min: 220, max: 560, step: 1 },
}

export type Look = Pick<Settings, 'theme' | 'font' | 'lines' | 'textWidth' | 'sidebarWidth'>

export const lookOf = ({ theme, font, lines, textWidth, sidebarWidth }: Look): Look => ({
  theme,
  font,
  lines,
  textWidth,
  sidebarWidth,
})

export const readSettings = (): Promise<Settings> =>
  chrome.storage.sync.get({ ...DEFAULTS }) as Promise<unknown> as Promise<Settings>

export const saveSettings = (changes: Partial<Settings>) => chrome.storage.sync.set(changes)

/** A reader's own CSS can be larger than what Chrome syncs, so it stays on this computer. */
export const readCss = async () => (await chrome.storage.local.get({ css: '' })).css as string
export const saveCss = (css: string) => chrome.storage.local.set({ css })

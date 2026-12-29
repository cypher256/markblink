export type Theme = 'auto' | 'light' | 'dark'
export type Font = 'sans' | 'serif' | 'mono'
export type SidebarTab = 'outline' | 'folder' | 'recent'

export interface Settings {
  theme: Theme
  font: Font
  /** The size of the text, in pixels. */
  fontSize: number
  /** The most the text may take of a wide window, in pixels. */
  textWidth: number
  sidebar: boolean
  /** In pixels. */
  sidebarWidth: number
  tab: SidebarTab
  /** Whether opened documents are kept in the list of recent files. Only the reader turns it on. */
  recent: boolean
}

/** Everything a reader can set, with its first value. Follows the reader to other computers. */
export const DEFAULTS: Settings = {
  theme: 'auto',
  font: 'sans',
  fontSize: 16,
  textWidth: 800,
  sidebar: true,
  sidebarWidth: 272,
  tab: 'outline',
  recent: false,
}

export const LIMITS = {
  fontSize: { min: 12, max: 28, step: 1 },
  textWidth: { min: 480, max: 1760, step: 20 },
  sidebarWidth: { min: 220, max: 560 },
}

export type Look = Pick<Settings, 'theme' | 'font' | 'fontSize' | 'textWidth'>

export const lookOf = ({ theme, font, fontSize, textWidth }: Look): Look => ({
  theme,
  font,
  fontSize,
  textWidth,
})

export const readSettings = (): Promise<Settings> =>
  chrome.storage.sync.get({ ...DEFAULTS }) as Promise<unknown> as Promise<Settings>

export const saveSettings = (changes: Partial<Settings>) => chrome.storage.sync.set(changes)

/** A reader's own CSS can be larger than what Chrome syncs, so it stays on this computer. */
export const readCss = async () => (await chrome.storage.local.get({ css: '' })).css as string
export const saveCss = (css: string) => chrome.storage.local.set({ css })

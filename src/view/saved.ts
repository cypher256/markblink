import { readTabSidebar, type TabSidebar } from '../folder/tree-state'
import { findLayout, type FoundLayout, keysOf, readLayouts, readSidebarWidth } from '../layout'
import { DEFAULTS, readCss, readSettings, type Settings } from '../settings'

/** Everything the reader has set that this document uses. */
export interface Saved {
  settings: Settings
  css: string
  found: FoundLayout
  /** The sidebar was open in this tab, and must not close while the reader uses it. */
  staysOpen: boolean
}

export async function readSaved(): Promise<Saved> {
  const { href } = location
  const tab = readTabSidebar(href)
  const [settings, css, layouts, sidebarWidth] = await Promise.all([
    readSettings(),
    readCss(),
    readLayouts(href),
    tab?.width ?? readSidebarWidth(href),
  ])
  return {
    // Version 0.1.0 had one width for all projects, which counts for those without their own.
    settings: { ...settings, sidebarWidth: sidebarWidth ?? settings.sidebarWidth },
    css,
    found: findLayout(layouts, href, settings),
    staysOpen: tab?.open ?? false,
  }
}

/** What the tab knows before anything is read. */
export const savedOf = ({ width, open, settings }: TabSidebar): Saved => {
  const known = Object.entries({ ...settings, sidebarWidth: width }).filter(
    // Other local pages may write there, too.
    ([name, value]) => typeof value === typeof DEFAULTS[name as keyof Settings],
  )
  const all: Settings = { ...DEFAULTS, ...Object.fromEntries(known) }
  return { settings: all, css: '', found: { layout: all, around: all }, staysOpen: open }
}

/** Calls back when any of it changes: in this tab, in another one, or on another computer. */
export function watchSaved(changed: () => void): void {
  const local = ['css', ...keysOf(location.href)]
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' || (area === 'local' && local.some((key) => key in changes))) changed()
  })
}

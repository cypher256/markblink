import { readTabWidth } from '../folder/tree-state'
import { findLayout, type FoundLayout, keysOf, readLayouts, readSidebarWidth } from '../layout'
import { readCss, readSettings, type Settings } from '../settings'

/** Everything the reader has set that this document uses. */
export interface Saved {
  settings: Settings
  css: string
  found: FoundLayout
}

export async function readSaved(): Promise<Saved> {
  const { href } = location
  const [settings, css, layouts, sidebarWidth] = await Promise.all([
    readSettings(),
    readCss(),
    readLayouts(href),
    readTabWidth(href) ?? readSidebarWidth(href),
  ])
  return {
    // Version 0.1.0 had one width for all projects, which counts for those without their own.
    settings: { ...settings, sidebarWidth: sidebarWidth ?? settings.sidebarWidth },
    css,
    found: findLayout(layouts, href, settings),
  }
}

/** Calls back when any of it changes: in this tab, in another one, or on another computer. */
export function watchSaved(changed: () => void): void {
  const local = ['css', ...keysOf(location.href)]
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' || (area === 'local' && local.some((key) => key in changes))) changed()
  })
}

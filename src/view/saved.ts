import { findLayout, type FoundLayout, keysOf, readLayouts } from '../layout'
import { readCss, readSettings, type Settings } from '../settings'

/** Everything the reader has set that this document uses. */
export interface Saved {
  settings: Settings
  css: string
  found: FoundLayout
}

export async function readSaved(): Promise<Saved> {
  const [settings, css, layouts] = await Promise.all([
    readSettings(),
    readCss(),
    readLayouts(location.href),
  ])
  return { settings, css, found: findLayout(layouts, location.href, settings) }
}

/** Calls back when any of it changes: in this tab, in another one, or on another computer. */
export function watchSaved(changed: () => void): void {
  const local = ['css', ...keysOf(location.href)]
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' || (area === 'local' && local.some((key) => key in changes))) changed()
  })
}

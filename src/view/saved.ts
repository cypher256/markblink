import { readTabLook } from '../folder/tree-state'
import { findSettings, keysOf, readLayout } from '../layout'
import { readCss, readSettings, type Settings } from '../settings'

/** Everything the reader has set that this document uses. */
export interface Saved {
  settings: Settings
  css: string
}

export async function readSaved(): Promise<Saved> {
  const { href } = location
  const [all, css, project] = await Promise.all([readSettings(), readCss(), readLayout(href)])
  return { settings: findSettings(all, project, readTabLook(href)), css }
}

/** Calls back when any of it changes: in this tab, in another one, or on another computer. */
export function watchSaved(changed: () => void): void {
  const local = ['css', ...keysOf(location.href)]
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' || (area === 'local' && local.some((key) => key in changes))) changed()
  })
}

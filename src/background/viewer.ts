import type { PartName } from '../parts'

/**
 * Loads the viewer into a tab. The extension must already have access to the page.
 *
 * Both parts are requested at once, so that this still completes when it is called from the popup
 * and the popup closes right away.
 */
export async function openViewer(tabId: number): Promise<void> {
  const target = { tabId }
  await Promise.all([
    chrome.scripting.insertCSS({ target, files: ['viewer.css'] }),
    chrome.scripting.executeScript({ target, files: ['viewer.js'], injectImmediately: true }),
  ])
}

export async function loadPartInto(tabId: number, part: PartName): Promise<void> {
  const target = { tabId }
  await Promise.all([
    part === 'math' && chrome.scripting.insertCSS({ target, files: ['math.css'] }),
    chrome.scripting.executeScript({ target, files: [`${part}.js`] }),
  ])
}

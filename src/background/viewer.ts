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
    chrome.scripting.executeScript({ target, files: [`${part}.js`], injectImmediately: true }),
  ])
}

/**
 * Loads a web page in the frame of a tab again, and says whether that is done. A reader who went on
 * to another page in the frame stays there.
 */
export async function reloadFrame(tabId: number, url: string): Promise<boolean> {
  const frames = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    injectImmediately: true,
    args: [url],
    func: (url) => {
      if (self === top || parent !== top) return false
      if (location.href.replace(/[?#].*/, '') !== url) return true
      // A page that asks before it is left would ask each time its file is saved.
      const leaving = document.createEvent('BeforeUnloadEvent')
      leaving.initEvent('beforeunload', false, true)
      dispatchEvent(leaving)
      if (leaving.defaultPrevented || leaving.returnValue) return false
      location.reload()
      return true
    },
  })
  return frames.some(({ result }) => result)
}

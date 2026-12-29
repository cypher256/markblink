import { hasFileAccess } from '../file-access'

const WAITING = 'waitingForFileAccess'

/** Marks the toolbar button for as long as local files cannot be read. */
export async function markMissingAccess(): Promise<void> {
  if (await hasFileAccess()) return
  await Promise.all([
    chrome.action.setBadgeText({ text: '!' }),
    chrome.action.setBadgeBackgroundColor({ color: '#c02632' }),
    chrome.action.setBadgeTextColor({ color: '#ffffff' }),
    chrome.action.setTitle({ title: chrome.i18n.getMessage('fileAccessMissing') }),
  ])
}

/**
 * Guides a new user to the file access switch, and tells them when they are ready.
 *
 * Turning the switch on makes Chrome reload the extension, which closes the guide. The reload
 * arrives here as an update, so the page can be opened again with the good news.
 */
export async function welcome(reason: `${chrome.runtime.OnInstalledReason}`): Promise<void> {
  if (await hasFileAccess()) {
    const { [WAITING]: waiting } = await chrome.storage.local.get(WAITING)
    if (!waiting) return
    await chrome.storage.local.remove(WAITING)
  } else {
    if (reason !== 'install') return
    await chrome.storage.local.set({ [WAITING]: true })
  }
  await openGuide()
}

/**
 * People who closed the guide forget the switch, and Markdown files keep opening as plain text. The
 * extension cannot see that without asking for the browsing history, so it opens the guide once more
 * the next time Chrome starts, and never again.
 */
export async function remindOnce(): Promise<void> {
  const { [WAITING]: waiting } = await chrome.storage.local.get(WAITING)
  if (waiting !== true || (await hasFileAccess())) return
  await chrome.storage.local.set({ [WAITING]: 'reminded' })
  await openGuide()
}

const openGuide = () => chrome.tabs.create({ url: 'welcome.html' })

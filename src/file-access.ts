export const hasFileAccess = () => chrome.extension.isAllowedFileSchemeAccess()

/** Only the user can turn this on, so take them straight to the switch. */
export const openFileAccessSetting = () =>
  chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` })

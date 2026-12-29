const SCRIPT_ID = 'sites'

/**
 * Runs the detector on the sites the user has allowed. Chrome's own permission list is the only
 * record of those sites, so removing access in Chrome's settings also works.
 */
export async function syncSites(): Promise<void> {
  const { origins = [] } = await chrome.permissions.getAll()
  const matches = origins.filter((origin) => !origin.startsWith('file:'))
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] })

  if (matches.length === 0) {
    if (registered.length > 0) await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] })
    return
  }
  const script: chrome.scripting.RegisteredContentScript = {
    id: SCRIPT_ID,
    matches,
    js: ['detect.js'],
    runAt: 'document_start',
  }
  if (registered.length > 0) await chrome.scripting.updateContentScripts([script])
  else await chrome.scripting.registerContentScripts([script])
}

export interface SavedFile {
  name: string
  html: string
}

const FOLDER = '/saved/'

/**
 * Saves a file for a page that may not do so itself, such as a raw file on GitHub: the background
 * answers for an address of its own, and says that it is a download. Chrome then saves the file and
 * closes the tab again.
 *
 * The file waits in Chrome's memory and not in a variable, because Chrome may stop the background
 * at any time and start it again for the answer.
 */
export async function saveFile({ name, html }: SavedFile): Promise<void> {
  const path = FOLDER + crypto.randomUUID()
  await chrome.storage.session.set({ [path]: { name, html } })
  await chrome.tabs.create({ url: path, active: false })
}

export const isSaved = (address: string) => new URL(address).pathname.startsWith(FOLDER)

/** Answers with a file that is waiting to be saved, and forgets it. */
export async function answerSaved(address: string): Promise<Response> {
  const { pathname } = new URL(address)
  const { [pathname]: file } = await chrome.storage.session.get<Record<string, SavedFile>>(pathname)
  await chrome.storage.session.remove(pathname)
  if (!file) return new Response(null, { status: 404 })
  return new Response(file.html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-disposition': asDownload(file.name),
    },
  })
}

/** The name in the form of RFC 8187, which allows fewer characters than `encodeURIComponent`. */
export const asDownload = (name: string) =>
  `attachment; filename*=UTF-8''${encodeURIComponent(name).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  )}`

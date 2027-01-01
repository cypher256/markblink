import { request } from './messages'

/** Its place in the storage of the tab says that the rest is there, too. */
const MARK = 'markblink-tab'
/** All tabs together have 10 MB, and nobody opens so many folders. */
const LIMIT = 20_000

/**
 * Keeps something for the next page in this tab, or drops it. Chrome opens about one in a hundred
 * local files with an empty storage, so the extension has a copy, also only in memory.
 */
export function keepForTab(key: string, text: string | null, copy = text): void {
  if (text === null) sessionStorage.removeItem(key)
  else sessionStorage.setItem(key, text)
  void request('keep', { key, text: copy && copy.length > LIMIT ? null : copy })
}

/** Call this before anything is read, so that all of it is there again. */
export async function recallTab(): Promise<void> {
  try {
    if (sessionStorage.getItem(MARK) !== null) return
    // No document was here before this one, so nothing is kept. Asking could take as long as Chrome
    // needs to start the background.
    const isFirst =
      navigation.entries().length === 1 && navigation.activation?.navigationType !== 'reload'
    const kept = isFirst ? {} : await request('recall', {})
    // The next page asks again.
    if (!kept) return
    for (const [key, text] of Object.entries(kept)) sessionStorage.setItem(key, text)
    sessionStorage.setItem(MARK, '')
  } catch {
    // Pages in a sandbox have no storage.
  }
}

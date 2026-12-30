import { request } from '../messages'

const isLocal = location.protocol === 'file:'

/** Reads the file as Chrome shows it, where every line ends in the same way. */
async function readFile(): Promise<string | null> {
  const text = await request('read', { encoding: document.characterSet })
  return text?.replace(/\r\n?/g, '\n') ?? null
}

/**
 * Returns the text of the document in the current page.
 *
 * Chrome guesses the encoding of local files from their beginning. When a long file has its first
 * non-ASCII character near the end, the guess is wrong, so check the file itself.
 */
export async function readSource(): Promise<string> {
  const shown = document.querySelector('body > pre')?.textContent ?? ''
  if (!isLocal || /^UTF-/i.test(document.characterSet)) return shown
  return (await readFile()) ?? shown
}

const INTERVAL = 700

interface Watcher {
  /** The local file was saved with another text. */
  changed: (text: string) => unknown
  /** The file is still as it was at the last look. */
  paused: () => void
}

export function watchSource(text: string, { changed, paused }: Watcher): void {
  if (!isLocal) return
  let modified: string | null = null
  let timer = 0

  const check = async () => {
    clearTimeout(timer)
    if (document.hidden) return
    const now = await request('modified', {})
    const before = text
    let isWritten = true
    // Times have whole seconds, so a file that was just saved may change again unnoticed.
    const fresh = now !== null && Date.now() - Date.parse(now) < 3000
    if (now !== null && (now !== modified || fresh)) {
      const next = await readFile()
      // Some editors empty a file before they write it.
      isWritten = next !== null && (next !== '' || now === modified)
      if (next !== null && isWritten) {
        modified = now
        if (next !== text) await changed((text = next))
      }
    }
    if (isWritten && text === before) paused()
    clearTimeout(timer)
    timer = window.setTimeout(check, INTERVAL)
  }
  document.addEventListener('visibilitychange', check)
  void check()
}

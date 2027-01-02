import { request } from '../messages'

const isLocal = location.protocol === 'file:'

/** Reads the file as Chrome shows it, where every line ends in the same way. */
async function readFile(): Promise<string | null> {
  const text = await request('read', { encoding: document.characterSet })
  return text?.replace(/\r\n?/g, '\n') ?? null
}

/** These letters are the same in every encoding. Others start with an escape sign, so leave it out. */
const isPlain = (text: string) => !/[^\t\n\r\x20-\x7e]/.test(text)

/**
 * Returns the text of the document in the current page.
 *
 * Chrome guesses the encoding of local files from their beginning. When a long file has its first
 * non-ASCII character near the end, the guess is wrong, so check the file itself. Do that also when
 * something else is on the page, because another extension may have taken the text off it.
 */
export async function readSource(): Promise<string> {
  const shown = document.querySelector(
    isLocal ? 'body > pre:only-child' : 'body > pre',
  )?.textContent
  if (!isLocal) return shown ?? ''
  if (shown !== undefined && (/^UTF-/i.test(document.characterSet) || isPlain(shown))) return shown
  return (await readFile()) ?? shown ?? ''
}

const INTERVAL = 700

interface Watcher {
  /** The reader has come to the page, for the first time or again. */
  shown: () => Promise<void>
  /** The local file was saved with another text. */
  changed: (text: string, modified: string | null) => unknown
  /** The page has looked at the file. `isSame` when it is still as it was at the look before. */
  looked: (modified: string | null, isSame: boolean) => void
}

export function watchSource(text: string, { shown, changed, looked }: Watcher): void {
  if (!isLocal) return
  let modified: string | null = null
  /** Times have whole seconds, so a file may change again unnoticed soon after it was saved. */
  let wasFresh = false
  let wasEmpty = false
  let timer = 0
  let isFirst = true

  const check = async () => {
    clearTimeout(timer)
    if (document.hidden) return
    const now = await request('modified', {})
    const before = text
    let isWritten = true
    if (now !== null && (now !== modified || wasFresh)) {
      // Not at the next look, which may come much later.
      const isFresh = Date.now() - Date.parse(now) < 3000
      const next = await readFile()
      // Many programs empty a file before they write it, so it must be empty at two looks.
      isWritten = next !== null && (next !== '' || text === '' || wasEmpty)
      wasEmpty = next === ''
      if (next !== null && isWritten) {
        modified = now
        wasFresh = isFresh
        if (next !== text) await changed((text = next), now)
      }
    }
    if (isWritten && text === before) looked(now, !isFirst)
    isFirst = false
    clearTimeout(timer)
    timer = window.setTimeout(check, INTERVAL)
  }
  const come = async () => {
    if (document.hidden) return
    await shown()
    await check()
  }
  document.addEventListener('visibilitychange', come)
  void come()
}

interface PastSearch {
  text: string
  /** The folder that was searched. */
  top: string
}

const KEY = 'searches'
const LIMIT = 100

/** Only in memory, until Chrome closes. */
const readAll = async (): Promise<PastSearch[]> =>
  (await chrome.storage.session.get<{ [KEY]: PastSearch[] }>({ [KEY]: [] }))[KEY]

/** What was searched for in a folder, in those inside it and in those around it, the newest last. */
export async function readPastSearches(folder: string): Promise<string[]> {
  return (await readAll())
    .filter(({ top }) => top.startsWith(folder) || folder.startsWith(top))
    .map(({ text }) => text)
    .filter((text, i, all) => all.lastIndexOf(text) === i)
}

/** One at a time, because more than one tab may search. */
let keeping = Promise.resolve()

export function keepSearch(text: string, top: string): Promise<void> {
  keeping = keeping
    .catch(() => {})
    .then(async () => {
      const others = (await readAll()).filter((one) => one.text !== text || one.top !== top)
      await chrome.storage.session.set({ [KEY]: [...others, { text, top }].slice(-LIMIT) })
    })
  return keeping
}

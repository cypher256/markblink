interface PastSearch {
  text: string
  /** The folder that was searched. */
  top: string
  isDraft: boolean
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

export function keepSearch(text: string, top: string, isDraft: boolean): Promise<void> {
  keeping = keeping
    .catch(() => {})
    .then(async () => {
      const all = await readAll()
      const isSame = (one: PastSearch) => one.text === text && one.top === top
      const others = all.filter((one) => !isSame(one))
      const last = all.at(-1)
      // Nobody has searched for "app" who has gone on to write "apple".
      if (last?.isDraft && last.top === top && !isSame(last) && text.startsWith(last.text))
        others.pop()
      // What was once meant stays.
      const isStillDraft = isDraft && all.find(isSame)?.isDraft !== false
      const one = { text, top, isDraft: isStillDraft }
      await chrome.storage.session.set({ [KEY]: [...others, one].slice(-LIMIT) })
    })
  return keeping
}

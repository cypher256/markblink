import { codeOf, placesOf } from '../layout'
import { isAfter, readNow } from '../moment'
import type { Progress, Reading } from '../messages'
import { createQueue } from './in-turn'
import { walk } from './walk'

const PREFIX = 'reading:'
const PROGRESS = 'progress:'
const TIMES = 'read-times'
/** In bytes. All that Markblink keeps in memory has to fit into 10 MB. */
const LIMIT = 5_000_000
/** So many folders are looked through for changes, because the reader has not asked for it. */
const FOLDERS = 2000

/** When documents were read, by the codes of their addresses. */
type ReadTimes = Record<string, number>

const inTurn = createQueue()

const codeFor = (url: string) => codeOf(placesOf(url)[0]!)

/** Until the browser closes. */
export const keepReading = (url: string, progress: Progress, reading?: Reading): Promise<void> =>
  inTurn(() => save(url, progress, reading))

/** Keeps what a page knew before an update, unless another tab with the same document knew more. */
export const takeOver = (url: string, progress: Progress, reading?: Reading): Promise<void> =>
  inTurn(async () => {
    const readAt = (await recallTimes())[codeFor(url)] ?? 0
    if (progress.time > readAt) await save(url, progress, reading)
  })

async function save(url: string, progress: Progress, reading?: Reading): Promise<void> {
  const code = codeFor(url)
  const key = PROGRESS + code
  const saved = await chrome.storage.session.get<Record<string, unknown>>([TIMES, key])
  const times = (saved[TIMES] ?? {}) as ReadTimes
  const last = saved[key] as Progress | undefined
  // Another tab has not heard yet that the reader has read all of them.
  if (last?.isAllRead && progress.time < last.time) return
  times[code] = progress.time
  await chrome.storage.session.set({
    [key]: progress,
    [TIMES]: times,
    ...(reading && { [PREFIX + code]: reading }),
  })
}

export async function recallReading(url: string): Promise<[Reading, Progress] | null> {
  const [text, progress] = [PREFIX + codeFor(url), PROGRESS + codeFor(url)]
  const saved = await inTurn(() =>
    chrome.storage.session.get<Record<string, unknown>>([text, progress]),
  )
  if (saved[text] && saved[progress]) return [saved[text] as Reading, saved[progress] as Progress]
  // Only another document takes up more room.
  await inTurn(forgetOldReadings)
  return null
}

/** The documents in a folder, and in those inside it, that the reader does not know as they are. */
export async function findChanged(root: string): Promise<Document[]> {
  const documents = await listDocuments(root)
  return inTurn(() => pickChanged(documents))
}

/** Only a page knows what is in a document, so each is marked, for when it is opened. */
export async function readAll(root: string): Promise<void> {
  const documents = await listDocuments(root)
  await inTurn(async () => {
    const times = await recallTimes()
    const saved: Record<string, Progress> = {}
    for (const [href, modified] of await pickChanged(documents)) {
      const code = codeFor(href)
      const time = readNow(modified)
      times[code] = time
      saved[PROGRESS + code] = { marks: [], time, isAllRead: true }
    }
    await chrome.storage.session.set({ ...saved, [TIMES]: times })
  })
}

type Document = [href: string, modified: number]

async function listDocuments(root: string): Promise<Document[]> {
  const all: Document[] = []
  await walk(
    root,
    (documents) => {
      for (const { href, time = 0 } of documents) all.push([href, time])
    },
    (folders) => folders < FOLDERS,
  )
  return all
}

/**
 * Those that were saved after they were read, and those that still have marks, which may be there
 * only for a picture. Of one that was never read, nobody could tell the reader what has changed.
 */
async function pickChanged(documents: Document[]): Promise<Document[]> {
  const times = await recallTimes()
  const read = documents.filter(([href]) => times[codeFor(href)] !== undefined)
  const saved = await chrome.storage.session.get<Record<string, Progress>>(
    read.map(([href]) => PROGRESS + codeFor(href)),
  )
  return read.filter(([href, modified]) => {
    const code = codeFor(href)
    const marks = saved[PROGRESS + code]?.marks ?? []
    return marks.length > 0 || isAfter(modified, times[code]!)
  })
}

async function recallTimes(): Promise<ReadTimes> {
  const saved = await chrome.storage.session.get<{ [TIMES]?: ReadTimes }>(TIMES)
  return saved[TIMES] ?? {}
}

async function forgetOldReadings(): Promise<void> {
  const saved = await chrome.storage.session.get<Record<string, unknown>>(null)
  const times = await recallTimes()
  let size = 0
  const old = Object.keys(saved)
    .filter((key) => key.startsWith(PREFIX))
    .map((key) => key.slice(PREFIX.length))
    .toSorted((a, b) => (times[b] ?? 0) - (times[a] ?? 0))
    .filter((code) => (size += new Blob([JSON.stringify(saved[PREFIX + code])]).size) > LIMIT)
  if (old.length === 0) return
  for (const code of old) delete times[code]
  await chrome.storage.session.remove(old.flatMap((code) => [PREFIX + code, PROGRESS + code]))
  await chrome.storage.session.set({ [TIMES]: times })
}

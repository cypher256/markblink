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
interface ReadTimes {
  /** Any later change to a document that was not read is new. */
  since: number
  read: Record<string, number>
}

const inTurn = createQueue()

const codeFor = (url: string) => codeOf(placesOf(url)[0]!)

/** Until the browser closes. */
export const keepReading = (url: string, progress: Progress, reading?: Reading): Promise<void> =>
  inTurn(async () => {
    const times = await recallTimes()
    const code = codeFor(url)
    times.read[code] = progress.time
    await chrome.storage.session.set({
      [PROGRESS + code]: progress,
      [TIMES]: times,
      ...(reading && { [PREFIX + code]: reading }),
    })
  })

export async function recallReading(url: string): Promise<[Reading, Progress] | number> {
  const [text, progress] = [PREFIX + codeFor(url), PROGRESS + codeFor(url)]
  const saved = await inTurn(() =>
    chrome.storage.session.get<Record<string, unknown>>([text, progress]),
  )
  if (saved[text] && saved[progress]) return [saved[text] as Reading, saved[progress] as Progress]
  // Only another document takes up more room.
  await inTurn(forgetOldReadings)
  const { since, read } = await inTurn(recallTimes)
  // It may have been read, and forgotten since.
  return Math.max(since, read[codeFor(url)] ?? 0)
}

/** From now on, a change to a document that was not read is new. */
export const startReading = (): Promise<void> =>
  inTurn(async () => chrome.storage.session.set({ [TIMES]: await recallTimes() }))

/** The documents in a folder, and in those inside it, that have changed since they were read. */
export async function findChanged(root: string): Promise<[href: string, time: number][]> {
  const { since, read } = await inTurn(recallTimes)
  const changed: [string, number][] = []
  await walk(
    root,
    (documents) => {
      for (const { href, time = 0 } of documents) {
        if (isAfter(time, since) && isAfter(time, read[codeFor(href)] ?? 0))
          changed.push([href, time])
      }
    },
    (folders) => folders < FOLDERS,
  )
  return changed
}

/** Forgets what was in them, so that they are like documents that nobody has changed yet. */
export async function readAll(root: string): Promise<void> {
  const changed = (await findChanged(root)).map(([href, time]) => [codeFor(href), time] as const)
  await inTurn(async () => {
    const times = await recallTimes()
    for (const [code, time] of changed) times.read[code] = readNow(time)
    await chrome.storage.session.remove(
      changed.flatMap(([code]) => [PREFIX + code, PROGRESS + code]),
    )
    await chrome.storage.session.set({ [TIMES]: times })
  })
}

async function recallTimes(): Promise<ReadTimes> {
  const saved = await chrome.storage.session.get<{ [TIMES]?: ReadTimes }>(TIMES)
  return saved[TIMES] ?? { since: Date.now(), read: {} }
}

async function forgetOldReadings(): Promise<void> {
  const saved = await chrome.storage.session.get<Record<string, unknown>>(null)
  const { read } = await recallTimes()
  let size = 0
  const old = Object.keys(saved)
    .filter((key) => key.startsWith(PREFIX))
    .map((key) => key.slice(PREFIX.length))
    .toSorted((a, b) => (read[b] ?? 0) - (read[a] ?? 0))
    .filter((code) => (size += new Blob([JSON.stringify(saved[PREFIX + code])]).size) > LIMIT)
  await chrome.storage.session.remove(old.flatMap((code) => [PREFIX + code, PROGRESS + code]))
}

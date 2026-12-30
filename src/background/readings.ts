import { codeOf, placesOf } from '../layout'
import type { Reading } from '../messages'
import { walk } from './walk'

const PREFIX = 'reading:'
const TIMES = 'read-times'
/** All that Markblink keeps in memory has to fit into 10 MB. */
const LIMIT = 5_000_000
/** So many folders are looked through for changes, because the reader has not asked for it. */
const FOLDERS = 2000

/** When documents were read, by the codes of their addresses. */
interface ReadTimes {
  /** Any later change to a document that was not read is new. */
  since: number
  read: Record<string, number>
}

/** One at a time, because more than one tab may have read something. */
let working: Promise<unknown> = Promise.resolve()

function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const result = working.catch(() => {}).then(work)
  working = result
  return result
}

const codeFor = (url: string) => codeOf(placesOf(url)[0]!)

/** Until the browser closes. */
export const keepReading = (url: string, reading: Reading): Promise<void> =>
  inTurn(async () => {
    const times = await recallTimes()
    times.read[codeFor(url)] = reading.time
    await chrome.storage.session.set({ [PREFIX + codeFor(url)]: reading, [TIMES]: times })
  })

export async function recallReading(url: string): Promise<Reading | null> {
  const key = PREFIX + codeFor(url)
  const reading = (await chrome.storage.session.get<Record<string, Reading>>(key))[key]
  // Only another document takes up more room.
  if (!reading) await inTurn(forgetOldReadings)
  return reading ?? null
}

/** From now on, a change to a document that was not read is new. */
export const startReading = (): Promise<void> =>
  inTurn(async () => chrome.storage.session.set({ [TIMES]: await recallTimes() }))

/** The documents in a folder, and in those inside it, that have changed since they were read. */
export async function findChanged(root: string): Promise<[href: string, time: number][]> {
  const { since, read } = await inTurn(recallTimes)
  const changed: [string, number][] = []
  // Times of files have whole seconds, and one may change again in the second it was read.
  const isAfter = (time: number, moment: number) => time > moment - 1000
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

async function recallTimes(): Promise<ReadTimes> {
  const saved = await chrome.storage.session.get<{ [TIMES]?: ReadTimes }>(TIMES)
  return saved[TIMES] ?? { since: Date.now(), read: {} }
}

async function forgetOldReadings(): Promise<void> {
  const saved = Object.entries(await chrome.storage.session.get<Record<string, Reading>>(null))
  let size = 0
  const old = saved
    .filter(([key]) => key.startsWith(PREFIX))
    .toSorted(([, a], [, b]) => b.time - a.time)
    .filter(([, reading]) => (size += JSON.stringify(reading).length) > LIMIT)
  if (old.length > 0) await chrome.storage.session.remove(old.map(([key]) => key))
}

import { codeOf, placesOf } from '../layout'
import { isAfter, readNow } from '../moment'
import type { Changed, Progress, Reading } from '../messages'
import { readModified } from '../source/file'
import { createQueue } from './in-turn'
import { SKIPPED, walk } from './walk'

const PREFIX = 'reading:'
const PROGRESS = 'progress:'
const TIMES = 'read-times'
const SEEN = 'seen'
/** In bytes. All that Markblink keeps in memory has to fit into 10 MB. */
const LIMIT = 5_000_000
/** So many folders are looked through for changes, because the reader has not asked for it. */
const FOLDERS = 2000

/** When documents were read, by the codes of their addresses. */
type ReadTimes = Record<string, number>

/** What was there when the reader looked at a tree, all as codes of addresses. */
interface Seen {
  /** When each tree was first looked at, by its top. */
  trees: Record<string, number>
  documents: string[]
}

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
  if (!progress.isNew) await getToKnow([code])
  // Another tab has not heard yet that the reader has read all of them.
  if (last?.isAllRead && progress.time < last.time) return
  times[code] = progress.time
  await chrome.storage.session.set({
    [key]: progress,
    [TIMES]: times,
    ...(reading && { [PREFIX + code]: reading }),
  })
}

export async function recallReading(
  url: string,
): Promise<{ kept: [Reading, Progress] | null; isNew: boolean }> {
  const [kept, isNew] = await Promise.all([recall(url), isAdded(url)])
  return { kept, isNew }
}

async function recall(url: string): Promise<[Reading, Progress] | null> {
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
export async function findChanged(root: string): Promise<Changed[]> {
  const tree = await lookAt(root)
  return inTurn(() => pickChanged(tree))
}

/** Only a page knows what is in a document, so each is marked, for when it is opened. */
export async function readAll(root: string): Promise<void> {
  const tree = await lookAt(root)
  await inTurn(async () => {
    const times = await recallTimes()
    const saved: Record<string, Progress> = {}
    const changed = await pickChanged(tree)
    await getToKnow(changed.map(([href]) => codeFor(href)))
    for (const [href, modified] of changed) {
      const code = codeFor(href)
      // Nobody has opened it, so there is no old text to compare it with later.
      if (times[code] === undefined) continue
      const time = readNow(modified)
      times[code] = time
      saved[PROGRESS + code] = { marks: [], time, isAllRead: true }
    }
    await chrome.storage.session.set({ ...saved, [TIMES]: times })
  })
}

/** What is in a tree just now. */
interface Tree {
  root: string
  /** When somebody began to look. */
  time: number
  documents: { href: string; code: string; modified: number }[]
  /** All folders have answered, and there are not too many of them. */
  isWhole: boolean
}

async function lookAt(root: string): Promise<Tree> {
  const time = Date.now()
  const documents: Tree['documents'] = []
  let isWhole = true
  const folders = await walk(
    root,
    (found) => {
      for (const { href, time: modified = 0 } of found)
        documents.push({ href, code: codeFor(href), modified })
    },
    (folders) => folders < FOLDERS,
    () => (isWhole = false),
  )
  return { root, time, documents, isWhole: isWhole && folders < FOLDERS }
}

/**
 * Those that are new, those that were saved after they were read, and those that still have marks,
 * which may be there only for a picture. Of any other, nobody could tell the reader what has changed.
 */
async function pickChanged(tree: Tree): Promise<Changed[]> {
  const added = await pickAdded(tree)
  const times = await recallTimes()
  const saved = await chrome.storage.session.get<Record<string, Progress>>(
    tree.documents
      .filter(({ code }) => times[code] !== undefined)
      .map(({ code }) => PROGRESS + code),
  )
  return tree.documents
    .filter(({ code, modified }) => {
      if (added.has(code)) return true
      const readAt = times[code]
      if (readAt === undefined) return false
      return (saved[PROGRESS + code]?.marks.length ?? 0) > 0 || isAfter(modified, readAt)
    })
    .map(({ href, code, modified }) => [href, modified, added.has(code)])
}

/** Tells which documents have come into the tree, and remembers that the others are there. */
async function pickAdded(tree: Tree): Promise<Set<string>> {
  const seen = await recallSeen()
  const known = new Set(seen.documents)
  const others = tree.documents.filter(({ code }) => !known.has(code))
  const added = others.filter(({ href, modified }) => cameAfter(seen, href, modified))
  const codes = new Set(added.map(({ code }) => code))
  const top = codeOf(tree.root)
  const isFirst = tree.isWhole && seen.trees[top] === undefined
  if (isFirst) seen.trees[top] = tree.time
  if (isFirst || others.length > added.length) {
    for (const { code } of others) if (!codes.has(code)) seen.documents.push(code)
    await chrome.storage.local.set({ [SEEN]: seen })
  }
  return codes
}

/**
 * Whether a document that nobody knows was written after somebody looked at the place where it is.
 * One that was only moved or renamed still has its old time.
 */
function cameAfter({ trees }: Seen, href: string, modified: number): boolean {
  const places = placesOf(href).slice(1)
  if (places.some((place) => SKIPPED.test(place))) return false
  return isAfter(modified, Math.min(...places.flatMap((place) => trees[codeOf(place)] ?? [])))
}

/** The same for the document of a page, which may be open before the tree has looked again. */
async function isAdded(url: string): Promise<boolean> {
  const seen = await inTurn(recallSeen)
  if (seen.documents.includes(codeFor(url)) || Object.keys(seen.trees).length === 0) return false
  const modified = await readModified(url).catch(() => null)
  return cameAfter(seen, url, Date.parse(modified ?? ''))
}

/** When the browser starts. */
export const forgetSeen = (): Promise<void> => inTurn(() => chrome.storage.local.remove(SEEN))

async function getToKnow(codes: string[]): Promise<void> {
  const seen = await recallSeen()
  const known = new Set(seen.documents)
  const others = codes.filter((code) => !known.has(code))
  if (others.length === 0 || Object.keys(seen.trees).length === 0) return
  seen.documents.push(...others)
  await chrome.storage.local.set({ [SEEN]: seen })
}

/** Not only in memory, which an update of the extension empties. Then, all would seem to be old. */
async function recallSeen(): Promise<Seen> {
  const saved = await chrome.storage.local.get<{ [SEEN]?: Seen }>(SEEN)
  return saved[SEEN] ?? { trees: {}, documents: [] }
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

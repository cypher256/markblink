import type { Entry } from '../folder/list'
import { findLinks } from '../folder/links'
import { type Found, findIn, type Query, type Results } from '../folder/search'
import { decode } from '../source/file'
import { walk } from './walk'

/** Where to stop, in case somebody searches a whole disk. */
const FOLDERS = 20_000
const BYTES = 200_000_000
/** So many documents are shown. */
const SHOWN = 300
/** How often to show what has been found so far, in milliseconds. */
const PACE = 200

interface Document {
  /** The size and the time of the file, or nothing when it may still be changing. */
  stamp: string | undefined
  text: string
}

/**
 * What the last search has read, so that the next page does not have to read it again. It is only
 * in the memory of the background, which Chrome ends when it has nothing to do for a while.
 */
let latest = new Map<string, Document>()

type Port = Pick<chrome.runtime.Port, 'onMessage' | 'onDisconnect' | 'postMessage' | 'sender'>

/** Searches the documents in a folder for a page, for as long as the page is there. */
export function answerSearch(port: Port): void {
  // Only a local file may ask.
  if (!port.sender?.url?.startsWith('file:')) return
  const search = new Search((results) => port.postMessage(results))
  port.onMessage.addListener((query: Query) => {
    const isQuestion = Boolean(query.target) || query.words.length > 0
    if (query.root.startsWith('file:///') && isQuestion) search.ask(query)
  })
  port.onDisconnect.addListener(() => search.stop())
}

class Search {
  #documents = new Map<string, Document>()
  readonly #found = new Map<string, Found>()
  #query: Query | undefined
  /** Goes up when the reading has to start anew. */
  #turn = 0
  #reading = false
  /** What was read already may have changed since then, so all of it is looked at once more. */
  #isAskedAgain = false
  #isPart = false
  #sent = 0

  constructor(private readonly send: (results: Results) => void) {}

  ask(query: Query): void {
    const isElsewhere = query.root !== this.#query?.root
    this.#query = query
    if (isElsewhere) {
      const known = [...latest, ...this.#documents].filter(([href]) => href.startsWith(query.root))
      latest = this.#documents = new Map(known)
    }
    this.#found.clear()
    for (const [href, { text }] of this.#documents) this.#look(href, text)
    if (isElsewhere || (query.again && !this.#reading)) void this.#read(query.root)
    else if (query.again) this.#isAskedAgain = true
    this.#show()
  }

  stop(): void {
    this.#turn++
  }

  #look(href: string, text: string): void {
    const { root, words, matchCase, target } = this.#query!
    const found = target
      ? findLinks(href, text, target)
      : findIn(href, root, text, words, matchCase)
    if (found) this.#found.set(href, found)
    else this.#found.delete(href)
  }

  #show(): void {
    this.#sent = performance.now()
    const inOrder = [...this.#found.values()].sort((a, b) => (a.href < b.href ? -1 : 1))
    this.send({
      id: this.#query!.id,
      found: inOrder.slice(0, SHOWN),
      total: inOrder.length,
      isPart: this.#isPart,
      done: !this.#reading,
    })
  }

  /** Looks through all folders, and reads the documents that are new or have changed. */
  async #read(root: string): Promise<void> {
    const turn = ++this.#turn
    const isOver = () => turn !== this.#turn
    this.#reading = true
    this.#isAskedAgain = false
    this.#isPart = false
    const seen = new Set<string>()
    let bytes = 0

    const readDocument = async ({ href, stamp, size = 0 }: Entry) => {
      bytes += size
      if (bytes > BYTES) return
      const known = this.#documents.get(href)
      if (known && known.stamp !== undefined && known.stamp === stamp) {
        seen.add(href)
        return
      }
      const text = decode(await (await fetch(href)).arrayBuffer(), 'utf-8')
      if (isOver()) return
      seen.add(href)
      this.#documents.set(href, { stamp, text })
      this.#look(href, text)
    }
    const folders = await walk(
      root,
      (documents) => documents.map((document) => () => readDocument(document)),
      (folders) => {
        if (isOver()) return false
        if (performance.now() - this.#sent > PACE) this.#show()
        return folders < FOLDERS && bytes < BYTES
      },
    )
    if (isOver()) return
    this.#reading = false
    this.#isPart = folders >= FOLDERS || bytes >= BYTES
    for (const href of this.#documents.keys()) {
      if (seen.has(href)) continue
      this.#documents.delete(href)
      this.#found.delete(href)
    }
    if (this.#isAskedAgain) return this.#read(root)
    this.#show()
  }
}

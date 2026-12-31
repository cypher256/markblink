import { decode } from '../view/decode'
import { plainAround } from './plain'

/** The name of the connection between the tree and the background. */
export const SEARCH = 'search'

export interface Query {
  id: number
  /** The folder to search, with everything in it. */
  root: string
  words: string[]
  /** Tell capital letters from small ones. */
  matchCase?: boolean
  /** Look for links to this document, and not for the words. */
  target?: string
  /** Look for changed files, too, and not only for other words. */
  again: boolean
}

export interface Hit {
  /** Counted from 0. */
  line: number
  /** The line, or a part of it when it is long. */
  text: string
  /** Where the words are in the text: start and end. */
  marks: [number, number][]
  /** What to look for in the document, when it differs from line to line. */
  words?: string[]
}

export interface Found {
  href: string
  hits: Hit[]
  /** How many more lines there are. */
  more: number
}

export interface Results {
  id: number
  found: Found[]
  /** How many documents there are, also those that are too many to show. */
  total: number
  /** The folder is too large to search all of it. */
  isPart: boolean
  done: boolean
}

/** So many lines are shown for a document. */
export const LINES = 5
const LENGTH = 160
/** How much of a line to show before the first word, in narrow letters. So is the sidebar. */
const BEFORE = 12

/** File names on a Mac can hold letters and their marks apart, unlike what a keyboard types. */
const normalize = (value: string, matchCase: boolean) => {
  const normal = value.normalize('NFKC')
  return matchCase ? normal : normal.toLowerCase()
}

export const wordsOf = (typed: string) => typed.normalize('NFC').split(/\s+/).filter(Boolean)

export const matcher = (words: string[], matchCase = false) =>
  new RegExp(
    words
      .toSorted((a, b) => b.length - a.length)
      .map((word) => word.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&'))
      .join('|'),
    matchCase ? 'g' : 'gi',
  )

/** The words that are not in the path below the top of the tree. */
export function wordsNotIn(
  address: string,
  root: string,
  words: string[],
  matchCase = false,
): string[] {
  const path = normalize(decode(address.slice(root.length)), matchCase)
  return words.filter((word) => !path.includes(normalize(word, matchCase)))
}

/**
 * Finds a document by its path, by lines with all words in them, or by both: the lines then need
 * only the words that are not in the path.
 */
export function findIn(
  href: string,
  root: string,
  text: string,
  words: string[],
  matchCase = false,
): Found | undefined {
  const missing = wordsNotIn(href, root, words, matchCase)
  const lines = findLines(text, missing.length > 0 ? missing : words, matchCase)
  if (missing.length > 0 && lines.hits.length === 0) return
  return { href, ...lines }
}

function findLines(
  text: string,
  words: string[],
  matchCase: boolean,
): Pick<Found, 'hits' | 'more'> {
  const [longest, ...others] = words
    .toSorted((a, b) => b.length - a.length)
    .map((word) => matcher([word], matchCase))
  const all = matcher(words, matchCase)
  const hits: Hit[] = []
  let more = 0
  let line = 0
  let counted = 0
  longest!.lastIndex = 0
  for (let match = longest!.exec(text); match; match = longest!.exec(text)) {
    const start = text.lastIndexOf('\n', match.index - 1) + 1
    let end = text.indexOf('\n', match.index)
    if (end < 0) end = text.length
    longest!.lastIndex = end
    if (others.length > 0) {
      const whole = text.slice(start, end)
      if (!others.every((other) => whole.search(other) >= 0)) continue
    }
    if (hits.length === LINES) {
      more++
      continue
    }
    for (; ; line++) {
      const next = text.indexOf('\n', counted)
      if (next < 0 || next >= start) break
      counted = next + 1
    }
    // What was found may be a sign of Markdown, or in the address of a link.
    const row = plainAround(text, start, end, match.index)
    const isThere = [longest!, ...others].every((word) => row.search(word) >= 0)
    hits.push({ line, ...cut(isThere ? row : text.slice(start, end), all) })
  }
  return { hits, more }
}

/** Where to begin, so that a word is in sight and no other one is cut in two. */
function startOf(line: string, word: number): number {
  let from = word
  // Chinese and Japanese letters are about twice as wide as others.
  for (let width = 0; from > 0 && width < BEFORE; from--)
    width += line[from - 1]! < '\u1100' ? 1 : 2
  if (from === 0 || !/^\w\w/.test(line.slice(from - 1))) return from
  return from + line.slice(from, word).match(/^\w*\W?/)![0].length
}

/** The part of a line around the first word. */
export function cut(line: string, words: RegExp): Pick<Hit, 'text' | 'marks'> {
  const whole = line.trim()
  const from = startOf(whole, whole.search(words))
  const text = (from > 0 ? '…' : '') + whole.slice(from, from + LENGTH)
  const marks = [...text.matchAll(words)].map(({ index, 0: { length } }): [number, number] => [
    index,
    index + length,
  ])
  return { text, marks }
}

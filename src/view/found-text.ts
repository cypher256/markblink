import { matcher } from '../folder/search'
import type { Goal } from './goal'

/** The text of elements in one piece, and where each part of it is on the page. */
class PageText {
  readonly text: string
  readonly #nodes: { node: Text; start: number }[] = []

  constructor(root: Element) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (node) =>
        node instanceof Text
          ? NodeFilter.FILTER_ACCEPT
          : (node as Element).matches('.ui, svg')
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_SKIP,
    })
    const parts: string[] = []
    let start = 0
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text) {
      this.#nodes.push({ node, start })
      parts.push(node.data)
      start += node.length
    }
    this.text = parts.join('')
  }

  range(start: number, end: number): Range {
    const range = document.createRange()
    range.setStart(...this.#at(start))
    // The end belongs to the last letter, and not to the node after it.
    const [node, offset] = this.#at(end - 1)
    range.setEnd(node, offset + 1)
    return range
  }

  #at(index: number): [Text, number] {
    const { node, start } = this.#nodes[lastBefore(this.#nodes, index)]!
    return [node, index - start]
  }
}

/** The last item that starts at the index or before it. */
function lastBefore(items: { start: number }[], index: number): number {
  let low = 0
  let high = items.length
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (items[middle]!.start <= index) low = middle
    else high = middle
  }
  return low
}

/** What stays of the source when Markdown becomes a page. */
const withoutSigns = (source: string) =>
  source.replace(/^[ \t]*(?:\d+[.)]|[-*+>#]+)[ \t]+|\]\([^)\n]*\)|<[^>\n]*>/gm, '')

const LETTERS = /[\p{L}\p{N}]+/gu
const lettersOf = (value: string) => (value.match(LETTERS) ?? []).join('').toLowerCase()

/**
 * Where a line of the source is in the text of the page. Compares only letters and digits, because
 * the signs of Markdown are not on the page. Of several places, it is the one that is about as far
 * down as the line.
 */
export function locateLine(source: string, line: number, words: string[], text: string): number {
  const lines = withoutSigns(source).split('\n')
  const before = lettersOf(lines.slice(0, line).join('\n')).length
  const whole = before + lettersOf(lines.slice(line).join('\n')).length

  const runs: { start: number; at: number }[] = []
  const parts: string[] = []
  let length = 0
  for (const { 0: run, index } of text.matchAll(LETTERS)) {
    runs.push({ start: length, at: index })
    parts.push(run.toLowerCase())
    length += run.length
  }
  const letters = parts.join('')
  const expected = whole > 0 ? (before / whole) * length : 0
  const longest = words.toSorted((a, b) => b.length - a.length)[0] ?? ''
  for (const wanted of [lettersOf(lines[line] ?? ''), lettersOf(longest)]) {
    if (!wanted) continue
    let best = -1
    for (let i = letters.indexOf(wanted); i >= 0; i = letters.indexOf(wanted, i + 1)) {
      if (best < 0 || Math.abs(i - expected) < Math.abs(best - expected)) best = i
    }
    if (best < 0) continue
    const run = runs[lastBefore(runs, best)]!
    return run.at + best - run.start
  }
  return -1
}

/** Colors the words of a search in the document. It changes nothing in the document itself. */
export class FoundText {
  readonly #all = new Highlight()
  readonly #here = new Highlight()
  readonly #ranges = new WeakMap<Element, Range[]>()
  #words: RegExp | undefined
  /** The word that the reader came for: its block, and where it is in the text of the block. */
  #goal: { block: Element; start: number; end: number } | undefined

  constructor(private readonly article: HTMLElement) {
    // The later one is painted over the other.
    CSS.highlights.set('markblink-found', this.#all)
    CSS.highlights.set('markblink-here', this.#here)
  }

  /** Colors the words, and returns the block with the place that the goal names. */
  show({ words, line }: Goal, source: string): Element | undefined {
    this.clear()
    this.#words = matcher(words)
    if (line !== undefined) this.#goal = this.#find(source, line, words)
    this.mark(this.#blocks())
    return this.#goal?.block
  }

  /** Where the word is that the reader came for. */
  getBoundingClientRect(): DOMRect {
    const [range] = this.#here as unknown as Set<Range>
    // A feature may just be changing the block, and has taken the word out of the page.
    const isThere = range && !range.collapsed && range.startContainer.isConnected
    return (isThere ? range : this.#goal!.block).getBoundingClientRect()
  }

  clear(): void {
    this.#words = this.#goal = undefined
    this.#all.clear()
    this.#here.clear()
  }

  /** Call this again for blocks that a feature has changed. */
  mark(blocks: Element[]): void {
    if (!this.#words) return
    for (const block of blocks) {
      for (const range of this.#ranges.get(block) ?? []) this.#all.delete(range)
      const page = new PageText(block)
      const ranges = [...page.text.matchAll(this.#words)].map(({ index, 0: { length } }) =>
        page.range(index, index + length),
      )
      for (const range of ranges) this.#all.add(range)
      this.#ranges.set(block, ranges)
      if (this.#goal?.block !== block || this.#goal.end > page.text.length) continue
      this.#here.clear()
      this.#here.add(page.range(this.#goal.start, this.#goal.end))
    }
  }

  #blocks(): Element[] {
    return [...this.article.children].flatMap((part) => [...part.children])
  }

  #find(source: string, line: number, words: string[]) {
    const blocks = this.#blocks().map((block) => ({ block, text: new PageText(block).text }))
    const index = locateLine(source, line, words, blocks.map(({ text }) => text).join('\n'))
    if (index < 0) return
    let start = 0
    const starts = blocks.map(({ text }) => {
      const item = { start }
      start += text.length + 1
      return item
    })
    const found = lastBefore(starts, index)
    const { block, text } = blocks[found]!
    const from = index - starts[found]!.start
    const all = [...text.matchAll(this.#words!)]
    const word = all.find((match) => match.index + match[0].length > from) ?? all.at(-1)
    if (!word) return { block, start: from, end: from + 1 }
    return { block, start: word.index, end: word.index + word[0].length }
  }
}

import { codeOf } from '../layout'
import type { Block } from './blocks'

/** Blocks that can be long, and what counts in them instead of the whole block. */
const LISTS = 'ul, ol, .table-scroller, .footnotes'
/** Not those that a diagram brings with it. */
const ITEMS = ':is(li, tr):not(svg *)'

/** What changes on its own: an item of a list, a row of a table, or a whole block. */
export interface Passage {
  element: Element
  /** Stands for what the document says there. */
  code: string
}

const known = new WeakMap<Block, Passage[]>()

/** The passages of a block, as they came from the document, before features changed them. */
export function passagesOf(block: Block): Passage[] {
  let passages = known.get(block)
  if (!passages) known.set(block, (passages = readPassages(block)))
  return passages
}

function readPassages({ key, node }: Block): Passage[] {
  if (!(node instanceof Element)) return []
  if (!node.matches(LISTS)) return [{ element: node, code: codeOf(key) }]
  // Nothing in a template runs or loads.
  const template = document.createElement('template')
  template.innerHTML = key
  const items = template.content.querySelectorAll(ITEMS)
  return [...node.querySelectorAll(ITEMS)].map((element, i) => ({
    element,
    code: codeOf(contentOf(items[i]!)),
  }))
}

/** An item without the lists in it, whose items count on their own. */
function contentOf(item: Element): string {
  const copy = item.cloneNode(true) as Element
  for (const list of copy.querySelectorAll('ul, ol')) list.remove()
  // One empty line in a list puts every item into a paragraph.
  return copy.outerHTML.replace(/<\/?p>|\n/g, '')
}

/** Codes, each as often as it is there. */
export class Tally {
  readonly #counts = new Map<string, number>()

  constructor(codes: string[] = []) {
    this.add(codes)
  }

  add(codes: string[]): void {
    for (const code of codes) this.#counts.set(code, (this.#counts.get(code) ?? 0) + 1)
  }

  /** Takes one out, and tells whether it was there. */
  take(code: string): boolean {
    const count = this.#counts.get(code) ?? 0
    if (count > 0) this.#counts.set(code, count - 1)
    return count > 0
  }
}

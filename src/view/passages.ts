import { codeOf } from '../layout'
import type { Block } from './blocks'

/** Blocks that can be long, and what counts in them instead of the whole block. */
const LISTS = 'ul, ol, .table-scroller, .footnotes'
/** Not those that a diagram brings with it. */
const ITEMS = ':is(li, tr):not(svg *)'

/** What changes on its own: an item of a list, a row of a table, or a whole block. */
export interface Passage {
  element: Element
  /** Stands for what the document says there, also for its formatting. */
  code: string
  /** What the reader can read there. */
  text: string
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
  // Nothing in a template runs or loads.
  const template = document.createElement('template')
  template.innerHTML = key
  if (!node.matches(LISTS))
    return [{ element: node, code: codeOf(key), text: textOf(template.content) }]
  const items = [...template.content.querySelectorAll(ITEMS)]
  return [...node.querySelectorAll(ITEMS)].map((element, i) => {
    // The items of a list in it count on their own.
    const item = items[i]!.cloneNode(true) as HTMLElement
    for (const list of item.querySelectorAll('ul, ol')) list.remove()
    // One empty line in a list puts every item into a paragraph.
    const code = codeOf(item.outerHTML.replace(/<\/?p>|\n/g, ''))
    const text =
      item instanceof HTMLTableRowElement ? [...item.cells].map(textOf).join(' | ') : textOf(item)
    return { element, code, text }
  })
}

function textOf(part: ParentNode & Node): string {
  for (const end of part.querySelectorAll('br')) end.replaceWith('\n')
  for (const box of part.querySelectorAll('input')) box.replaceWith(box.checked ? '☑ ' : '☐ ')
  return part.textContent!.replace(/\n\n+/g, '\n').trim()
}

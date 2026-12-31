import { codeOf } from '../layout'
import type { Block } from './blocks'
import { filesIn } from './picture-files'

/** Blocks that can be long, and what counts in them instead of the whole block. */
const LISTS = 'ul, ol, .table-scroller, .footnotes'
/** Not those that a diagram brings with it. */
const ITEMS = ':is(li, tr):not(svg *)'

/** What a passage says, or said in an old version. */
export class Said {
  #text: string | undefined
  #files: string[] | undefined

  constructor(
    /** Stands for all that the passage says, also for its formatting. */
    readonly code: string,
    /** Without what features added. An item is still in its list, and a row in its table. */
    readonly html: string,
  ) {}

  /** What the reader can read there. */
  get text(): string {
    return (this.#text ??= textOf(contentOf(this.html)))
  }

  /** The local pictures in it, as codes for their addresses. */
  get files(): string[] {
    this.#files ??= /<img/i.test(this.html) ? filesIn(contentOf(this.html)).map(codeOf) : []
    return this.#files
  }

  /** Nothing in it can be seen, or nobody remembers it. */
  get isEmpty(): boolean {
    return !this.text && !/<(img|video|audio)\b/i.test(this.html)
  }
}

/** What changes on its own: an item of a list, a row of a table, or a whole block. */
export interface Passage {
  element: Element
  said: Said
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
  if (!node.matches(LISTS)) return [{ element: node, said: new Said(codeOf(key), key) }]
  const items = [...contentOf(key).querySelectorAll(ITEMS)]
  return [...node.querySelectorAll(ITEMS)].map((element, i) => {
    // The items of a list in it count on their own.
    const item = items[i]!.cloneNode(true) as Element
    for (const list of item.querySelectorAll('ul, ol')) list.remove()
    // One empty line in a list puts every item into a paragraph.
    const code = codeOf(item.outerHTML.replace(/<\/?p>|\n/g, ''))
    return { element, said: new Said(code, inPlace(item, items[i]!)) }
  })
}

/** An item with the empty lists or the table around it, so that it looks as it does there. */
function inPlace(item: Element, original: Element): string {
  let part = item
  let child = original
  for (let around = child.parentElement; around; around = child.parentElement) {
    const shell = around.cloneNode() as Element
    if (shell instanceof HTMLOListElement) {
      const items = [...around.children].filter(({ localName }) => localName === 'li')
      shell.start += items.indexOf(child)
    }
    shell.append(part)
    part = shell
    child = around
  }
  return part.outerHTML
}

/** Nothing in a template runs or loads. */
function contentOf(html: string): DocumentFragment {
  const template = document.createElement('template')
  template.innerHTML = html
  return template.content
}

function textOf(part: DocumentFragment): string {
  for (const end of part.querySelectorAll('br')) end.replaceWith('\n')
  for (const box of part.querySelectorAll('input')) box.replaceWith(box.checked ? '☑ ' : '☐ ')
  for (const cell of part.querySelectorAll('tr > * + *')) cell.prepend(' | ')
  return part.textContent!.replace(/\n\n+/g, '\n').trim()
}

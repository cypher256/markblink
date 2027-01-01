import { LINE } from '../render/syntax/lines'
import { Slugger } from './slug'

export interface Block {
  /** The block as it came from the document, before features changed it. */
  key: string
  node: ChildNode
  /** The parts of the block, each with the line of the source where it starts. */
  lines: [part: Element, line: number][]
}

/** The lines are not part of the key, or one new line would change all that is below it. */
export function toBlock(node: ChildNode, linesBefore = 0): Block {
  if (!(node instanceof Element)) return { key: node.textContent!, node, lines: [] }
  const lines: Block['lines'] = []
  for (const part of [node, ...node.querySelectorAll(`[${LINE}]`)]) {
    const line = Number(part.getAttribute(LINE))
    part.removeAttribute(LINE)
    if (line > 0) lines.push([part, line + linesBefore])
  }
  return { key: node.outerHTML, node, lines }
}

function showLines(lines: Block['lines']): void {
  for (const [part, line] of lines) {
    const count = part.matches('pre, code')
      ? part.textContent.replace(/\n$/, '').split('\n').length
      : 1
    const text = Array.from({ length: count }, (_, i) => line + i).join('\n')
    part.setAttribute(LINE, text)
  }
}

/** Shows the lines of a block that is still the same, but may have moved in the source. */
function moveLines(block: Block, { lines }: Block): void {
  if (lines.every(([, line], i) => line === block.lines[i]![1])) return
  block.lines = block.lines.map(([part], i) => [part, lines[i]![1]])
  showLines(block.lines)
}

/** Prepares sanitized HTML for the page and returns its top level nodes. */
export function prepareBlocks(
  content: DocumentFragment,
  slugger: Slugger,
  linesBefore = 0,
): Block[] {
  addHeadingIds(content, slugger)
  // Lets a wide table scroll by itself instead of widening the page.
  wrap(content, 'table', 'table-scroller')
  // A place for a button, or for a diagram instead of its source.
  wrap(content, 'pre:has(> code)', 'code-frame')
  for (const block of content.children) {
    // Each block follows its own language: left to right, or right to left.
    if (block instanceof HTMLElement && !block.matches('pre, .code-frame, [dir]'))
      block.dir = 'auto'
  }
  dropSpaceBetweenBlocks(content)
  return [...content.childNodes].map((node) => toBlock(node, linesBefore))
}

const INLINE = 'a, b, br, code, em, i, img, kbd, picture, span, strong, sub, sup, video'

/** A line break between two paragraphs shows nothing. One between two pictures does. */
function dropSpaceBetweenBlocks(content: DocumentFragment): void {
  const isInline = (node: Node | null) => node instanceof Element && node.matches(INLINE)
  for (const node of [...content.childNodes]) {
    if (!(node instanceof Text) || node.data.trim()) continue
    if (!isInline(node.previousSibling) || !isInline(node.nextSibling)) node.remove()
  }
}

function addHeadingIds(content: DocumentFragment, slugger: Slugger): void {
  for (const { id } of content.querySelectorAll('[id]')) slugger.reserve(id)
  for (const heading of content.querySelectorAll('h1, h2, h3, h4, h5, h6')) {
    if (!heading.id) heading.id = slugger.slug(heading.textContent)
  }
}

function wrap(content: DocumentFragment, selector: string, className: string): void {
  for (const element of content.querySelectorAll(selector)) {
    const frame = document.createElement('div')
    frame.className = className
    element.replaceWith(frame)
    frame.append(element)
  }
}

/** What is different after a change of the document. */
export interface Update {
  added: Block[]
  removed: Block[]
}

/** How many blocks go into one part of the page. */
const PART = 50

/**
 * Shows blocks in a container, and later only what changed in them. Blocks that stay keep their
 * place on the screen, their finished diagrams and their open details.
 *
 * The blocks are in parts, because Chrome skips the layout of what is off the screen, and keeping
 * track of thousands of single blocks would make scrolling slow.
 */
export class BlockList {
  #shown: Block[] = []

  constructor(private readonly container: HTMLElement) {}

  /** The blocks on the page, in their order. */
  get shown(): readonly Block[] {
    return this.#shown
  }

  /** Puts the blocks on the page and returns what is new on it, and what is gone. */
  update(blocks: Block[]): Update {
    const unused = Map.groupBy(this.#shown, ({ key }) => key)
    const added: Block[] = []
    const kept = new Set<Node>()
    this.#shown = blocks.map((block) => {
      const same = unused.get(block.key)?.shift()
      if (same) {
        kept.add(this.#inPart(same.node))
        moveLines(same, block)
      } else {
        added.push(block)
        showLines(block.lines)
      }
      return same ?? block
    })

    const returnToPlace = keepPlace(this.container, kept)
    const removed = [...unused.values()].flat()
    for (const { node } of removed) this.#inPart(node).remove()
    for (const part of [...this.container.children]) if (!part.firstChild) part.remove()

    let last: ChildNode | null = null
    let index = 0
    // Blocks that are already in their place stay untouched.
    for (; index < this.#shown.length; index++) {
      const child = this.#inPart(this.#shown[index]!.node)
      const next: ChildNode | null | undefined = last
        ? nextBlock(last)
        : this.container.firstChild?.firstChild
      if (!next) break
      if (child !== next) next.before(child)
      last = child
    }
    const rest = this.#shown.slice(index).map(({ node }) => this.#inPart(node))
    const parts: HTMLElement[] = []
    for (let i = 0; i < rest.length; i += PART) {
      const part = document.createElement('div')
      part.className = 'part'
      part.append(...rest.slice(i, i + PART))
      parts.push(part)
    }
    this.container.append(...parts)
    for (const part of this.container.children) splitPart(part)
    returnToPlace()
    return { added, removed }
  }

  /** The child of a part that holds a block, which a feature may have wrapped. */
  #inPart(node: ChildNode): ChildNode {
    let child = node
    while (child.parentElement && child.parentElement.parentElement !== this.container)
      child = child.parentElement
    return child
  }
}

/** A part that has grown with the file becomes several, or Chrome would have to lay out all of it. */
function splitPart(part: Element): void {
  while (part.childNodes.length > PART * 2) {
    const next = document.createElement('div')
    next.className = 'part'
    next.append(...[...part.childNodes].slice(-PART))
    part.after(next)
  }
}

const nextBlock = (block: ChildNode): ChildNode | null =>
  block.nextSibling ?? block.parentElement!.nextElementSibling?.firstChild ?? null

/** The elements of a document from the first one that ends below a line in the window. */
export function* blocksFrom(container: Element, line: number): Generator<Element> {
  const firstBelow = (elements: HTMLCollection) => {
    let low = 0
    let high = elements.length
    // They follow each other down the page, so halve.
    while (low < high) {
      const middle = (low + high) >> 1
      if (elements[middle]!.getBoundingClientRect().bottom <= line) low = middle + 1
      else high = middle
    }
    return low
  }
  const parts = container.children
  const first = firstBelow(parts)
  for (let i = first; i < parts.length; i++) {
    const { children } = parts[i]!
    for (let j = i === first ? firstBelow(children) : 0; j < children.length; j++)
      yield children[j]!
  }
}

/** Remembers where the first of the nodes in the window is, and later scrolls it back there. */
function keepPlace(container: Element, nodes: Set<Node>): () => void {
  if (scrollY === 0) return () => {}
  let anchor: Element | undefined
  for (const block of blocksFrom(container, 0)) {
    if (!nodes.has(block)) continue
    anchor = block
    break
  }
  if (!anchor) return () => {}
  const top = () => anchor.getBoundingClientRect().top
  const before = top()
  return () => scrollBy({ top: top() - before, behavior: 'instant' })
}

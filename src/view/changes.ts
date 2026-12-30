import { blocksFrom, type Update } from './blocks'
import { scrollUntilThere } from './place'

/** Blocks that can be long, and what to mark in them instead of the whole block. */
const LISTS = 'ul, ol, .table-scroller, .footnotes'
const ITEMS = 'li, tr'

/** Set on what is new. Not a class, which a document could use, too. */
export const MARK = 'data-markblink-new'

/**
 * Marks what is new when the file changes, and leads to what is off the screen.
 *
 * A mark goes with the next change after the reader has had it on the screen. One that has not been
 * seen yet stays, however often the file changes.
 *
 * Changes that follow each other without a pause count as one. A long file may be read while it is
 * still being written, and what comes back a moment later is not new.
 */
export class Changes {
  /** Tells how many changes are still to see, and goes to the next one. */
  readonly button = document.createElement('button')
  /** What the reader has not seen yet, with its content as it came from the document. */
  readonly #unseen = new Map<Element, string>()
  /** What was there when the file last paused, and is gone since. */
  #gone: string[] = []
  /** What was gone before the reader saw it. */
  readonly #missed = new Set<string>()
  #paused = true
  readonly #observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) if (isIntersecting) this.#see(target)
    this.#count()
  })

  constructor(private readonly article: HTMLElement) {
    this.button.type = 'button'
    this.button.className = 'changes-button ui'
    this.button.title = chrome.i18n.getMessage('nextChange')
    this.button.hidden = true
    this.button.addEventListener('click', () => {
      const { element } = this.#next() ?? {}
      if (!element) return
      // Even when it has nothing to show, such as an empty paragraph.
      this.#see(element)
      this.#count()
      void scrollUntilThere(element, innerHeight / 4)
    })
    // The next change may now be in the other direction.
    addEventListener('scrollend', () => this.#count())
  }

  /** The file is still as it was the last time. */
  pause(): void {
    this.#paused = true
  }

  /** Call this before the features change the added blocks. */
  show({ added, removed }: Update): void {
    if (this.#paused) {
      this.#paused = false
      this.#gone = []
      this.#missed.clear()
      for (const element of this.#marked()) {
        if (!this.#unseen.has(element)) element.removeAttribute(MARK)
      }
    }
    this.#gone.push(...removed)
    for (const [element, content] of this.#unseen) {
      if (element.isConnected) continue
      // The list around it may have been replaced, or the file may be half written.
      this.#missed.add(content)
      this.#see(element)
    }
    const parts = added.flatMap(splitBlock)
    if (parts.length > 0) {
      const known = Map.groupBy(this.#gone.flatMap(readBlock), (content) => content)
      for (const { element, content } of parts) {
        // Each one stands for one, so that one more of the same is new.
        const wasThere = known.get(content)?.pop() !== undefined
        if (wasThere && !this.#missed.has(content)) continue
        element.setAttribute(MARK, '')
        this.#unseen.set(element, content)
        this.#observer.observe(element)
      }
    }
    this.#count()
  }

  #see(element: Element): void {
    this.#unseen.delete(element)
    this.#observer.unobserve(element)
  }

  /** In the order of the document. */
  #marked(): Element[] {
    return [...this.article.querySelectorAll(`[${MARK}]`)]
  }

  #count(): void {
    const next = this.#next()
    this.button.hidden = !next
    if (!next) return
    const count = chrome.i18n.getMessage('changes', String(this.#unseen.size))
    this.button.textContent = `${next.isBelow ? '↓' : '↑'} ${count}`
  }

  /** The first change below what is on the screen, or else the first of all. */
  #next(): { element: Element; isBelow: boolean } | undefined {
    if (this.#unseen.size === 0) return
    const changes = this.#marked().filter((element) => this.#unseen.has(element))
    const { value: top } = blocksFrom(this.article, 0).next()
    let low = 0
    let high = top ? changes.length : 0
    // They are in order, so halve.
    while (low < high) {
      const middle = (low + high) >> 1
      if (isBefore(changes[middle]!, top!)) low = middle + 1
      else high = middle
    }
    const isBelow = top !== undefined && low < changes.length
    return { element: changes[isBelow ? low : 0]!, isBelow }
  }
}

const isBefore = (a: Element, b: Element) =>
  Boolean(b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_PRECEDING)

interface Part {
  element: Element
  content: string
}

/** What gets a mark of its own: the items of a list, the rows of a table, or the whole block. */
function splitBlock(block: Element): Part[] {
  if (!block.matches(LISTS)) return [{ element: block, content: block.outerHTML }]
  return [...block.querySelectorAll(ITEMS)].map((item) => ({
    element: item,
    content: contentOf(item),
  }))
}

/** The contents in a block that is gone, from its key. */
function readBlock(key: string): string[] {
  // Nothing in a template runs or loads.
  const template = document.createElement('template')
  template.innerHTML = key
  const block = template.content.firstElementChild
  return block?.matches(LISTS) ? splitBlock(block).map(({ content }) => content) : [key]
}

/** An item without the lists in it, whose items count on their own. */
function contentOf(item: Element): string {
  const copy = item.cloneNode(true) as Element
  for (const list of copy.querySelectorAll('ul, ol')) list.remove()
  // One empty line in a list puts every item into a paragraph.
  return copy.outerHTML.replace(/<\/?p>|\n/g, '')
}

import type { Reading } from '../messages'
import type { BlockList, Update } from './blocks'
import { type Passage, passagesOf, Tally } from './passages'
import { scrollUntilThere } from './place'
import { nameTime } from './times'

/** Set on what is new. Not a class, which a document could use, too. */
export const MARK = 'data-markblink-new'

/**
 * Marks what is new since the document was last read, and leads to what is off the screen.
 *
 * A mark goes with the next change after the reader has had it on the screen, or when they come back
 * to the document after they have seen all of them. One that has not been seen yet stays.
 *
 * Changes that follow each other without a pause count as one. A long file may be read while it is
 * still being written, and what comes back a moment later is not new.
 */
export class Changes {
  readonly #count = document.createElement('span')
  readonly #times = document.createElement('small')
  /** What the reader has not seen yet. */
  readonly #unseen = new Map<Element, string>()
  /** What was there when the file last paused, or when it was last read, and is gone since. */
  #gone = new Tally()
  /** What was gone before the reader saw it. */
  readonly #missed = new Set<string>()
  /** The document on the page is not half written. */
  #paused = false
  /** The reader has had the document in front of them since the page was opened. */
  #isOpen = false
  /** When the reader last had nothing left to see. */
  #readAt = Date.now()
  /** When the file was last changed, once the page has asked. */
  #changedAt: number | undefined
  readonly #observer = new IntersectionObserver((entries) => {
    const seen = entries.filter(({ isIntersecting }) => isIntersecting)
    for (const { target } of seen) this.#see(target)
    if (seen.length === 0) return
    this.update()
    this.#keep()
  })

  constructor(
    private readonly article: HTMLElement,
    private readonly blocks: BlockList,
    /** The buttons, which are there while something is marked. */
    private readonly bar: HTMLElement,
    /** Keeps what was read for the next time that the document is opened. */
    private readonly keep: (reading: Reading) => void,
  ) {
    const label = document.createElement('p')
    label.append(this.#count, this.#times)
    bar.firstElementChild!.after(label)
    this.update()
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.#keep()
    })
  }

  /** Goes to the next change below what is on the screen, or above it, and at the end around. */
  go(step: 1 | -1): void {
    const changes = this.#marked()
    if (this.bar.hidden || changes.length === 0) return
    const index = step > 0 ? countAbove(changes, innerHeight) : countAbove(changes, 0) - 1
    const element = changes.at(index % changes.length)!
    // Even when it has nothing to show, such as an empty paragraph.
    this.#see(element)
    this.update()
    this.#keep()
    void scrollUntilThere(element, innerHeight / 4)
  }

  /** The reader knows all of it, and nothing is marked any longer. */
  finish(): void {
    for (const element of this.#marked()) this.#drop(element)
    this.#missed.clear()
    this.#readAt = Date.now()
    this.update()
    this.#keep()
  }

  /**
   * Marks what is new since the document was last read, here or in another tab. Call this whenever
   * the reader comes to the page, before the file is looked at again.
   */
  compare({ known, seen, isDone, time }: Reading): void {
    // After a reload, the reader is still where they were.
    const isBack = isDone && !this.#isOpen && !isReload()
    const before = new Tally(isBack ? [...known, ...seen] : known)
    const marked = new Tally(isBack ? [] : seen)
    for (const passage of this.#passages()) {
      this.#drop(passage.element)
      if (before.take(passage.code)) continue
      if (marked.take(passage.code)) passage.element.setAttribute(MARK, '')
      else this.#mark(passage)
    }
    // The rest of the file may be on its way.
    this.#gone = before
    this.#readAt = time
    this.update()
  }

  /** The reader has the document in front of them, and the file is as it was at the last look. */
  pause(): void {
    const isNew = !this.#paused
    this.#paused = true
    this.#isOpen = true
    this.#gone = new Tally()
    this.#missed.clear()
    if (this.#unseen.size === 0) this.#readAt = Date.now()
    if (isNew) this.#keep()
  }

  /** Tells when the file was last changed. */
  date(modified: string | null): void {
    const time = Date.parse(modified ?? '')
    if (Object.is(time, this.#changedAt)) return
    this.#changedAt = time
    this.update()
  }

  /** Call this before the features change the added blocks. */
  show({ added, removed }: Update, modified: string | null): void {
    if (this.#paused) {
      this.#paused = false
      for (const element of this.#marked()) {
        if (!this.#unseen.has(element)) this.#drop(element)
      }
    }
    this.#gone.add(removed.flatMap(passagesOf).map(({ code }) => code))
    for (const [element, code] of this.#unseen) {
      if (element.isConnected) continue
      // The list around it may have been replaced, or the file may be half written.
      this.#missed.add(code)
      this.#see(element)
    }
    for (const passage of added.flatMap(passagesOf)) {
      // Each one stands for one, so that one more of the same is new.
      const wasThere = this.#gone.take(passage.code)
      if (!wasThere || this.#missed.has(passage.code)) this.#mark(passage)
    }
    this.date(modified)
    this.update()
  }

  /** Not while the file is being written, or what is missing then would be new the next time. */
  #keep(): void {
    if (!this.#paused) return
    const known: string[] = []
    const seen: string[] = []
    for (const { element, code } of this.#passages()) {
      if (!element.hasAttribute(MARK)) known.push(code)
      else if (!this.#unseen.has(element)) seen.push(code)
    }
    this.keep({ known, seen, isDone: this.#unseen.size === 0, time: this.#readAt })
  }

  #passages(): Passage[] {
    return this.blocks.shown.flatMap(passagesOf)
  }

  #mark({ element, code }: Passage): void {
    element.setAttribute(MARK, '')
    this.#unseen.set(element, code)
    this.#observer.observe(element)
  }

  #drop(element: Element): void {
    element.removeAttribute(MARK)
    this.#see(element)
  }

  #see(element: Element): void {
    this.#unseen.delete(element)
    this.#observer.unobserve(element)
  }

  /** In the order of the document. */
  #marked(): Element[] {
    return [...this.article.querySelectorAll(`[${MARK}]`)]
  }

  /** Shows how many changes there are. Call this also when the text goes out of sight. */
  update(): void {
    const { length } = this.#marked()
    this.bar.hidden = length === 0 || this.#changedAt === undefined || this.article.hidden
    // The path of the document makes room, and the tree has a dot beside its name.
    document.documentElement.toggleAttribute('data-changes', length > 0)
    if (this.bar.hidden) return
    const { size } = this.#unseen
    this.bar.toggleAttribute('data-unseen', size > 0)
    const counts = [String(length), String(size)]
    this.#count.textContent = chrome.i18n.getMessage(size > 0 ? 'changesUnseen' : 'changes', counts)
    this.#times.textContent = describeTimes(size > 0 ? this.#readAt : undefined, this.#changedAt!)
  }
}

/** How many of the elements, which follow each other down the page, start above a line. */
function countAbove(elements: Element[], line: number): number {
  let low = 0
  let high = elements.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (elements[middle]!.getBoundingClientRect().top < line) low = middle + 1
    else high = middle
  }
  return low
}

const isReload = () =>
  (performance.getEntriesByType('navigation') as PerformanceNavigationTiming[])[0]?.type ===
  'reload'

/** When the document changed, and when the reader read it, if there is something left to see. */
function describeTimes(readAt: number | undefined, changedAt: number): string {
  // The file cannot be read right now.
  if (Number.isNaN(changedAt)) return ''
  const changed = nameTime(changedAt)
  const read = readAt && nameTime(readAt)
  // While the reader looks on, the two are the same.
  return !read || read === changed
    ? chrome.i18n.getMessage('changedAt', changed)
    : chrome.i18n.getMessage('readAndChangedAt', [read, changed])
}

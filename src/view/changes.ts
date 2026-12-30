import type { Progress, Reading } from '../messages'
import type { BlockList } from './blocks'
import { ChangeNote } from './change-note'
import { compare, type Difference, type Known } from './diff'
import { type Passage, passagesOf } from './passages'
import { scrollUntilThere } from './place'
import { nameTime } from './times'

/** Set on what is new. Not a class, which a document could use, too. */
export const MARK = 'data-markblink-new'
/** Set where something is gone: `before` this passage, or `after` the last one. */
export const GONE = 'data-markblink-gone'

/** So much text is remembered for a document. Of a longer one, the reader sees only the marks. */
const LIMIT = 1_000_000

interface Mark extends Difference {
  /** The same change has the same key, also in another tab. */
  key: string
  /** The passage that has changed, or the one beside which something is gone. */
  element: Element
  time: number
  isSeen: boolean
}

/**
 * Marks what has changed since the document was last read, tells what was there before, and leads to
 * what is off the screen.
 *
 * A mark goes with the next change after the reader has had it on the screen, or when they come back
 * to the document after they have seen all of them. One that has not been seen yet stays.
 *
 * Changes that follow each other without a pause count as one. A long file may be read while it is
 * still being written, and what comes back a moment later is not new.
 */
export class Changes {
  readonly note = new ChangeNote()
  readonly #count = document.createElement('span')
  readonly #times = document.createElement('small')
  /** The document as the reader knows it. */
  #known: Known[] | undefined
  /** Nobody can tell what was there before, only that it was something else. */
  #isCut = false
  /** The document as it is on the page. */
  #now: Known[] = []
  /** What is different between the two, in the order of the page. */
  #marks: Mark[] = []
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
    if (seen.length === 0) return
    for (const { target } of seen) this.#see(target)
    this.update()
    this.#keep()
  })

  constructor(
    private readonly article: HTMLElement,
    private readonly blocks: BlockList,
    /** The buttons, which are there while something is marked. */
    private readonly bar: HTMLElement,
    /** Keeps what was read for the next time that the document is opened. */
    private readonly keep: (progress: Progress, reading?: Reading) => void,
  ) {
    const label = document.createElement('p')
    label.append(this.#count, this.#times)
    bar.firstElementChild!.after(label)
    this.update()
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.#keep()
    })
    // Also when it is pressed, because a finger does not hover.
    for (const type of ['pointermove', 'click'] as const)
      addEventListener(type, (event) => this.#point(event), { passive: true })
  }

  /** Goes to the next change below what is on the screen, or above it, and at the end around. */
  async go(step: 1 | -1): Promise<void> {
    const places = this.#places()
    if (this.bar.hidden || places.length === 0) return
    const index = step > 0 ? countAbove(places, innerHeight) : countAbove(places, 0) - 1
    const place = places.at(index % places.length)!
    // Even when it has nothing to show, such as an empty paragraph.
    this.#see(place)
    this.update()
    this.#keep()
    await scrollUntilThere(place, innerHeight / 4)
    this.#describe(place)
  }

  /** The reader knows all of it, and nothing is marked any longer. */
  finish(): void {
    // The dot beside its name goes, too.
    document.documentElement.setAttribute('data-read', '')
    this.#known = this.#now
    this.#isCut = false
    this.#readAt = Date.now()
    this.#mark()
    this.#keep(true)
  }

  /**
   * Marks what is new since the document was last read, here or in another tab. Call this whenever
   * the reader comes to the page, before the file is looked at again.
   */
  recall(reading: Reading, { marks, isDone, time }: Progress): void {
    // After a reload, the reader is still where they were.
    const isBack = isDone && !this.#isOpen && !isReload()
    this.#known = (isBack && reading.now) || reading.known
    this.#isCut = reading.isCut
    this.#readAt = time
    this.#mark(new Map(marks.map(([key, time, isSeen]) => [key, { time, isSeen }])))
  }

  /** The reader sees the document for the first time, so all that is there now is not new. */
  begin(): void {
    if (!this.#known) this.#mark()
  }

  /** Tells when the file was last changed. */
  date(modified: string | null): void {
    const time = Date.parse(modified ?? '')
    if (Object.is(time, this.#changedAt)) return
    this.#changedAt = time
    for (const mark of this.#marks) if (Number.isNaN(mark.time)) mark.time = time
    if (this.note.place) this.#describe(this.note.place)
    this.update()
  }

  /** The reader has the document in front of them, and the file is as it was at the last look. */
  pause(): void {
    const isNew = !this.#paused
    this.#paused = true
    this.#isOpen = true
    if (this.#marks.every(({ isSeen }) => isSeen)) this.#readAt = Date.now()
    if (isNew) this.#keep(true)
  }

  /** Marks what is new after a change on the page. */
  show(modified: string | null): void {
    if (this.#paused) {
      this.#paused = false
      this.#forgetSeen()
    }
    this.#changedAt = Date.parse(modified ?? '')
    this.#mark()
  }

  /** What the reader has seen is no longer new when the next change comes. */
  #forgetSeen(): void {
    const isNew = new Map(this.#marks.map((mark) => [mark.now, mark]))
    const isGone = Map.groupBy(
      this.#marks.filter(({ before, isSeen }) => before !== undefined && !isSeen),
      ({ before }) => before,
    )
    const next: Known[] = []
    for (let i = 0; i <= this.#now.length; i++) {
      for (const { old } of isGone.get(i) ?? []) next.push(this.#known![old!]!)
      const passage = this.#now[i]
      const mark = isNew.get(i)
      if (!passage) continue
      if (!mark || mark.isSeen) next.push(passage)
      else if (mark.old !== undefined) next.push(this.#known![mark.old]!)
    }
    this.#known = next
  }

  /** Compares the page with what the reader knows. */
  #mark(before = new Map(this.#marks.map((mark) => [mark.key, mark as Seen]))): void {
    for (const { element } of this.#marks) {
      element.removeAttribute(MARK)
      element.removeAttribute(GONE)
      this.#observer.unobserve(element)
    }
    this.note.hide()
    const passages: Passage[] = this.blocks.shown.flatMap(passagesOf)
    this.#now = passages.map(({ code, text }) => [code, text])
    this.#known ??= this.#now
    const times = new Map<string, number>()
    this.#marks = compare(this.#known, this.#now).flatMap((difference) => {
      const { old, now, before: place } = difference
      const element = passages[now ?? place!]?.element ?? passages.at(-1)?.element
      // Too much text to remember, so that nobody can tell what it was.
      if (!element || (now === undefined && !this.#known![old!]![1])) return []
      const change = `${this.#known![old!]?.[0] ?? ''}>${this.#now[now!]?.[0] ?? ''}`
      const time = (times.get(change) ?? 0) + 1
      times.set(change, time)
      const key = time > 1 ? `${change}#${time}` : change
      if (now !== undefined) element.setAttribute(MARK, '')
      else element.setAttribute(GONE, passages[place!] ? 'before' : 'after')
      const known = before.get(key)
      return {
        ...difference,
        key,
        element,
        time: known?.time ?? this.#changedAt ?? NaN,
        isSeen: known?.isSeen ?? false,
      }
    })
    for (const { element, isSeen } of this.#marks) if (!isSeen) this.#observer.observe(element)
    this.update()
  }

  /** Something new may have taken the place of what is gone, which counts as one change. */
  #places(marks = this.#marks): Element[] {
    return [...new Set(marks.map(({ element }) => element))]
  }

  #see(element: Element): void {
    for (const mark of this.#marks) if (mark.element === element) mark.isSeen = true
    this.#observer.unobserve(element)
  }

  /**
   * Not while the file is being written, or what is missing then would be new the next time. All of
   * the text goes along only when it has changed.
   */
  #keep(isAll = false): void {
    if (!this.#paused) return
    const progress: Progress = {
      marks: this.#marks.map(({ key, time, isSeen }) => [key, time, isSeen]),
      isDone: this.#marks.every(({ isSeen }) => isSeen),
      time: this.#readAt,
    }
    if (!isAll) return this.keep(progress)
    const length = [...this.#known!, ...this.#now].reduce((sum, [, text]) => sum + text.length, 0)
    const isCut = this.#isCut || length > LIMIT
    const cut = (passages: Known[]): Known[] =>
      isCut ? passages.map(([code]) => [code, '']) : passages
    this.keep(progress, {
      isCut,
      known: cut(this.#known!),
      ...(this.#marks.length > 0 && { now: cut(this.#now) }),
    })
  }

  /** Shows how many changes there are. Call this also when the text goes out of sight. */
  update(): void {
    const { length } = this.#places()
    this.bar.hidden = length === 0 || this.#changedAt === undefined || this.article.hidden
    // The path of the document makes room, and the tree has a dot beside its name.
    document.documentElement.toggleAttribute('data-changes', length > 0)
    if (this.bar.hidden) return
    const unseen = this.#places(this.#marks.filter(({ isSeen }) => !isSeen)).length
    this.bar.toggleAttribute('data-unseen', unseen > 0)
    const counts = [String(length), String(unseen)]
    this.#count.textContent = chrome.i18n.getMessage(
      unseen > 0 ? 'changesUnseen' : 'changes',
      counts,
    )
    this.#times.textContent = describeTimes(unseen > 0 ? this.#readAt : undefined, this.#changedAt!)
  }

  /** Tells about the change whose line the reader points at. */
  #point({ clientX, clientY, target }: MouseEvent): void {
    if (this.#marks.length === 0 || this.article.hidden) return
    if (target instanceof Node && this.note.element.contains(target)) return
    const place = this.#findAt(clientX, clientY)
    if (!place) this.note.hide()
    else if (this.note.place !== place) this.#describe(place)
  }

  #findAt(x: number, y: number): Element | undefined {
    const places = this.#places()
    const next = countAbove(places, y)
    // The one below may have a line at its top, and an item may be inside another one.
    return places
      .slice(Math.max(0, next - 3), next + 1)
      .reverse()
      .find((place) => {
        const { left, right, top, bottom } = place.getBoundingClientRect()
        const beside = getComputedStyle(place).direction === 'rtl' ? x - right : left - x
        const isAt = (edge: number) => Math.abs(y - edge) < REACH
        const gone = place.getAttribute(GONE)
        const isOnShort = (gone === 'before' && isAt(top)) || (gone === 'after' && isAt(bottom))
        const isIn = place.hasAttribute(MARK) && y > top && y < bottom
        return beside < MARGIN && beside > (isOnShort ? -SHORT : -REACH) && (isIn || isOnShort)
      })
  }

  #describe(place: Element): void {
    const changes = this.#marks
      .filter(({ element }) => element === place)
      .map(({ old, now, time }) => ({
        old: old === undefined ? undefined : this.#known![old]![1],
        now: now === undefined ? undefined : this.#now[now]![1],
        time,
        isCut: this.#isCut,
      }))
    if (changes.length > 0) this.note.show(place, changes)
  }
}

type Seen = Pick<Mark, 'time' | 'isSeen'>

/** How far beside a passage its line can be, and how close is close enough, in pixels. */
const MARGIN = 44
const REACH = 8
/** How long the line is where something is gone. */
const SHORT = 40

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

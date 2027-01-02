import { codeOf } from '../layout'
import { isAfter, readNow } from '../moment'
import type { Progress, Reading } from '../messages'
import type { BlockList } from './blocks'
import { ChangeNote } from './change-note'
import { CompareView, type Mode, type Row } from './compare-view'
import { compare, type Difference } from './diff'
import type { Codes } from './kept-picture'
import { type Passage, passagesOf, Said } from './passages'
import type { Picture } from './pictures'
import { scrollUntilThere } from './place'
import { nameTime } from './times'

/** Set on what is new. Not a class, which a document could use, too. */
export const MARK = 'data-markblink-new'
/** Set where something is gone: `before` this passage, or `after` the last one. */
export const GONE = 'data-markblink-gone'

/** So much HTML is remembered for a document. Of a longer one, the reader sees only the marks. */
const LIMIT = 1_000_000

interface Mark extends Difference {
  /** The same change has the same key, also in another tab. */
  key: string
  /** The passage that has changed, or the one beside which something is gone. */
  element: Element
  /** The same while both versions are shown. */
  row?: Element
  time: number
  isSeen: boolean
}

/**
 * Marks what has changed since the document was last read, tells what was there before, and leads to
 * what is off the screen.
 *
 * The marks stay until the reader says that they have read all of it. Nobody else can know that, and
 * marks that go away by themselves are missed. What changes in the meantime is added to them.
 */
export class Changes {
  readonly note = new ChangeNote()
  readonly view = new CompareView()
  readonly #count = document.createElement('span')
  readonly #times = document.createElement('small')
  /** The document as the reader knows it. */
  #known: Said[] | undefined
  #knownPictures: Codes = {}
  /** Nobody can tell what was there before, only that it was something else. */
  #isCut = false
  /** The document as it is on the page. */
  #now: Said[] = []
  readonly #pictures = new Map<string, Picture>()
  /** All of them were looked at, if there are any. */
  #hasPictures = false
  /** What is different between the two, in the order of the page. */
  #marks: Mark[] = []
  /** The marks from the last time. Those of pictures come back later than the others. */
  #recalled = new Map<string, Seen>()
  /** The reader has read all of it, unless it has changed after that. */
  #isAllRead = false
  /** It was not there before, so there is nothing to compare it with. */
  #isNew = false
  /** The document on the page is not half written. */
  #paused = false
  /** The one that the reader knows was not, either. */
  #isSettled = false
  /** When there was last nothing marked. */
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
    /** Hears when nothing is left to compare. */
    private readonly emptied: () => void,
    /** Hears when other passages are marked. */
    private readonly marked: () => void,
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
    const places = this.#spots()
    if (this.bar.hidden || places.length === 0) return
    const index = step > 0 ? countAbove(places, innerHeight) : countAbove(places, 0) - 1
    const place = places.at(index % places.length)!
    // Even when it has nothing to show, such as an empty paragraph.
    this.#see(place)
    this.update()
    this.#keep()
    await scrollUntilThere(place, innerHeight / 4)
    if (!this.view.mode) this.#describe(place)
  }

  /**
   * Shows both versions in the place of the document, or the document again. Answers with where the
   * change is now that the reader was at, or that came next.
   */
  compareAs(mode: Mode | undefined): Element | undefined {
    if (mode && (this.#marks.length === 0 || this.#isAway)) return
    const spots = this.#spots()
    const spot = spots[Math.min(countAbove(spots, 0), spots.length - 1)]
    const mark = this.#marks.find((mark) => spotOf(mark) === spot)
    this.note.hide()
    if (mode) {
      this.view.mode = mode
      this.#showRows()
    } else {
      this.view.hide()
      for (const mark of this.#marks) mark.row = undefined
    }
    this.#observe()
    return mark && spotOf(mark)
  }

  /** The reader knows all of it, and nothing is marked any longer. */
  finish(): void {
    // The dot beside its name goes, too.
    document.documentElement.setAttribute('data-read', '')
    this.#known = this.#now
    this.#knownPictures = { ...this.#knownPictures, ...this.#codes() }
    this.#recalled.clear()
    this.#isCut = this.#isNew = false
    this.#isSettled = this.#paused
    this.#readAt = readNow(this.#changedAt ?? NaN)
    this.#mark()
    this.#keep(true)
  }

  /** Tells whether the document was not there before. Call this before `recall` or `begin`. */
  meet(isNew: boolean): void {
    this.#isNew = isNew
  }

  /**
   * Marks what is new since the document was last read, here or in another tab. Call this whenever
   * the reader comes to the page, before the file is looked at again.
   */
  recall({ known, isCut }: Reading, { marks, time, isAllRead }: Progress): void {
    this.#known = known.passages.map(([code, html]) => new Said(code, html))
    this.#isAllRead = isAllRead ?? false
    this.#knownPictures = { ...this.#codes(), ...known.pictures }
    this.#isCut = isCut
    this.#isSettled = true
    this.#readAt = time
    this.#recalled = new Map(marks.map(([key, time, isSeen]) => [key, { time, isSeen }]))
    this.#mark([])
  }

  /** The reader sees the document for the first time, so all that is there now is not new. */
  begin(): void {
    if (this.#known) this.update()
    else this.#mark()
  }

  /** Tells when the file was last changed. */
  date(modified: string | null): void {
    const time = Date.parse(modified ?? '')
    if (this.#isAllRead && !Number.isNaN(time)) {
      this.#isAllRead = false
      if (!isAfter(time, this.#readAt)) {
        this.#changedAt = time
        // The pictures of now are the ones that the reader knows, too.
        this.#knownPictures = {}
        return this.finish()
      }
    }
    if (Object.is(time, this.#changedAt)) return
    this.#changedAt = time
    for (const mark of this.#marks) if (Number.isNaN(mark.time)) mark.time = time
    if (this.note.place) this.#describe(this.note.place)
    if (this.view.mode) this.#showRows()
    // The rows with a time are other elements.
    this.#observe()
    this.update()
  }

  /** The reader has the document in front of them, and the file is as it was at the last look. */
  pause(): void {
    // The marks from the last time may still come back with the pictures.
    if (!this.#hasPictures && this.#recalled.size > 0) return
    const isNew = !this.#paused
    this.#paused = this.#isSettled = true
    if (this.#marks.length === 0) this.#readAt = readNow(this.#changedAt ?? NaN)
    if (isNew) this.#keep(true)
  }

  /** Marks what is new after a change on the page. */
  show(modified: string | null): void {
    this.#paused = false
    this.#changedAt = Date.parse(modified ?? '')
    this.#mark()
    this.#flash()
  }

  /** Lights up the count once, because what has just changed may be off the screen. */
  #flash(): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    this.#count.animate({ backgroundColor: ['var(--mark)', 'transparent'] }, 1500)
  }

  /** Tells that `showPictures` has heard of all pictures on the page. */
  completePictures(): void {
    this.#hasPictures = true
  }

  /** Marks the pictures that are not the ones that the reader knows. */
  showPictures(pictures: Map<string, Picture>): void {
    const found = [...pictures].map(([file, picture]) => [codeOf(file), picture] as const)
    // Another one has taken the place of one on the page.
    const isOther = found.some(([file]) => this.#pictures.has(file))
    if (isOther) this.#paused = false
    for (const [file, picture] of found) {
      this.#pictures.set(file, picture)
      this.#knownPictures[file] ??= picture.code
    }
    // It may also be the one that the reader knows, again.
    if (isOther || found.some(([file, { code }]) => this.#knownPictures[file] !== code))
      this.#mark()
    if (isOther) this.#flash()
    this.#keep(true)
  }

  #codes(): Codes {
    return Object.fromEntries([...this.#pictures].map(([file, { code }]) => [file, code]))
  }

  /** Compares the page with what the reader knows. */
  #mark(marks = this.#marks): void {
    const before = new Map([
      ...this.#recalled,
      ...marks.map((mark): [string, Seen] => [mark.key, mark]),
    ])
    for (const { element } of this.#marks) {
      element.removeAttribute(MARK)
      element.removeAttribute(GONE)
    }
    this.note.hide()
    const passages: Passage[] = this.blocks.shown.flatMap(passagesOf)
    this.#now = passages.map(({ said }) => said)
    this.#known ??= this.#now
    const times = new Map<string, number>()
    const isOther = (i: number, j: number) => this.#newPictures(i, j).length > 0
    this.#marks = compare(this.#known, this.#now, isOther).flatMap((difference) => {
      const { old, now, before: place } = difference
      const element = passages[now ?? place!]?.element ?? passages.at(-1)?.element
      if (!element || (now === undefined && this.#known![old!]!.isEmpty)) return []
      const pictures = this.#newPictures(old, now)
      const change = [
        `${this.#known![old!]?.code ?? ''}>${this.#now[now!]?.code ?? ''}`,
        ...pictures.map(({ code }) => code),
      ].join()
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
        time: known?.time ?? pictures[0]?.time ?? this.#changedAt ?? NaN,
        isSeen: known?.isSeen ?? false,
      }
    })
    if (this.view.mode) {
      if (this.#marks.length > 0) this.#showRows()
      else this.emptied()
    }
    this.#observe()
    this.update()
    this.marked()
  }

  /** What the files have now that passages name, where the reader knows another picture. */
  #newPictures(old: number | undefined, now: number | undefined): Picture[] {
    if (old === undefined || now === undefined) return []
    return this.#now[now]!.files.flatMap((file) => {
      const [known, picture] = [this.#knownPictures[file], this.#pictures.get(file)]
      return picture && known !== undefined && known !== picture.code ? [picture] : []
    })
  }

  #observe(): void {
    this.#observer.disconnect()
    for (const mark of this.#marks) if (!mark.isSeen) this.#observer.observe(spotOf(mark))
  }

  /** All of the document, with what is gone where it was. */
  #showRows(): void {
    const marks = Map.groupBy(this.#marks, ({ now, before }) => now ?? before!)
    const marked = new Map<Row, Mark>()
    const rows: Row[] = []
    for (let i = 0; i <= this.#now.length; i++) {
      const here = marks.get(i) ?? []
      for (const mark of here) {
        const row = {
          old: this.#known![mark.old!],
          now: this.#now[mark.now!],
          isChanged: true,
          time: mark.time,
        }
        marked.set(row, mark)
        rows.push(row)
      }
      const now = this.#now[i]
      if (now && !here.some((mark) => mark.now === i)) rows.push({ now, isChanged: false })
    }
    const elements = this.view.show(rows, { old: this.#knownPictures, now: this.#codes() })
    for (const [row, mark] of marked) mark.row = elements.get(row)
  }

  /** Something new may have taken the place of what is gone, which counts as one change. */
  #places(marks = this.#marks): Element[] {
    return [...new Set(marks.map(({ element }) => element))]
  }

  /** The same places, or their rows while both versions are shown. */
  #spots(): Element[] {
    return [...new Set(this.#marks.map(spotOf))]
  }

  #see(spot: Element): void {
    for (const mark of this.#marks) if (spotOf(mark) === spot) mark.isSeen = true
    this.#observer.unobserve(spot)
  }

  /**
   * Not while the file is being written, or what is missing then would be new the next time. All of
   * the text goes along only when it has changed.
   */
  #keep(isAll = false): void {
    if (this.#paused) this.keep(...this.#pack(isAll))
  }

  /** What the reader knows, also while the file is being written. */
  take(): [progress: Progress, reading?: Reading] | undefined {
    return this.#isSettled ? this.#pack(true) : undefined
  }

  #pack(isAll: boolean): [progress: Progress, reading?: Reading] {
    const progress: Progress = {
      marks: this.#marks.map(({ key, time, isSeen }) => [key, time, isSeen]),
      time: this.#readAt,
      ...(this.#isAllRead && { isAllRead: true as const }),
      ...(this.#isNew && { isNew: true as const }),
    }
    if (!isAll) return [progress]
    const length = this.#known!.reduce((sum, { html }) => sum + html.length, 0)
    const isCut = this.#isCut || length > LIMIT
    const passages = this.#known!.map(({ code, html }): [string, string] => [
      code,
      isCut ? '' : html,
    ])
    return [progress, { isCut, known: { passages, pictures: this.#knownPictures } }]
  }

  /** Something else is in the place of the document. */
  get #isAway(): boolean {
    return this.article.hidden && !this.view.mode
  }

  /** Shows how many changes there are. Call this also when the text goes out of sight. */
  update(): void {
    const { length } = this.#places()
    const isNew = this.#isNew && length === 0
    this.bar.hidden = (length === 0 && !isNew) || this.#changedAt === undefined || this.#isAway
    // The path of the document makes room, and the tree has a dot beside its name.
    document.documentElement.toggleAttribute('data-changes', length > 0)
    document.documentElement.toggleAttribute('data-new', this.#isNew)
    if (this.bar.hidden) return
    const unseen = this.#places(this.#marks.filter(({ isSeen }) => !isSeen)).length
    this.bar.toggleAttribute('data-unseen', unseen > 0)
    const counts = [String(length), String(unseen)]
    this.#count.textContent = chrome.i18n.getMessage(
      isNew ? 'newFile' : unseen > 0 ? 'changesUnseen' : 'changes',
      counts,
    )
    // A picture may be newer than the text.
    const times = this.#marks.map(({ time }) => time).filter((time) => !Number.isNaN(time))
    this.#times.textContent = describeTimes(
      unseen > 0 ? this.#readAt : undefined,
      Math.max(this.#changedAt!, ...times),
    )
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
        old: this.#known![old!],
        now: this.#now[now!],
        time,
        isCut: this.#isCut,
      }))
    const pictures = { old: this.#knownPictures, now: this.#codes() }
    if (changes.length > 0) this.note.show(place, changes, pictures)
  }
}

const spotOf = ({ row, element }: Mark): Element => row ?? element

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

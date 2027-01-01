import { codeOf } from '../layout'
import { sanitize } from '../render/sanitize'
import { type Block, BlockList } from './blocks'
import { compareWords } from './diff'
import { Enhancer } from './enhancer'
import { choosePictures, type Codes } from './kept-picture'
import { PageText } from './page-text'
import type { Said } from './passages'
import { nameTime } from './times'

const text = (name: string, value?: string) => chrome.i18n.getMessage(name, value)

/** Below each other, or side by side. */
export type Mode = 'inline' | 'side'

/** A passage in both versions, or in one of them. */
export interface Row {
  old?: Said
  now?: Said
  isChanged: boolean
  /** When the file was changed, if that is known. */
  time?: number
}

/** So many passages are shown around what has changed. */
const AROUND = 2
/** With more rows than this, the ones off the screen are laid out only when they come near. */
const LONG = 100

/** Shows what a document said before beside what it says now, in the place of the document. */
export class CompareView {
  readonly element = document.createElement('div')
  mode: Mode | undefined
  readonly #list = document.createElement('div')
  readonly #blocks = new BlockList(this.#list)
  readonly #enhancer = new Enhancer(this.#list, (rows) => {
    for (const row of rows) this.#markWords(row)
  })
  readonly #gone = new Highlight()
  readonly #added = new Highlight()
  readonly #ranges = new WeakMap<Node, [Highlight, Range][]>()
  /** What the reader has unfolded, by the codes of its passages. */
  readonly #unfolded = new Set<string>()
  #draw = () => {}

  constructor() {
    this.element.className = 'compare'
    this.element.hidden = true
    const head = document.createElement('div')
    head.className = 'compare-head ui'
    for (const side of ['Old', 'Now']) {
      const title = document.createElement('span')
      title.className = `compare-title compare-${side.toLowerCase()}`
      title.textContent = text(`compare${side}`)
      head.append(title)
    }
    this.#list.className = 'markblink'
    this.element.append(head, this.#list)
    CSS.highlights.set('markblink-gone', this.#gone)
    CSS.highlights.set('markblink-added', this.#added)
  }

  /** Shows the rows, and answers with the element of each that is on the page. */
  show(rows: Row[], pictures: { old: Codes; now: Codes }): Map<Row, Element> {
    const elements = new Map<Row, Element>()
    this.#draw = () => {
      const owners: (Row | undefined)[] = []
      /** Said once for changes that follow each other. */
      let time = ''
      const blocks = this.#fold(rows).map((part): Block => {
        const isFold = Array.isArray(part)
        const before = time
        time = isFold ? '' : timeOf(part)
        owners.push(isFold ? undefined : part)
        return isFold
          ? this.#foldBlock(part)
          : rowBlock(part, pictures, time === before ? '' : time)
      })
      this.element.hidden = false
      this.element.dataset.mode = this.mode
      this.#list.classList.toggle('long', blocks.length > LONG)
      const { added, removed } = this.#blocks.update(blocks)
      for (const { node } of removed) this.#forgetWords(node)
      this.#blocks.shown.forEach(({ node }, i) => {
        if (owners[i]) elements.set(owners[i], node as Element)
      })
      this.#enhancer.add(added.map(({ node }) => node as Element))
    }
    this.#draw()
    return elements
  }

  hide(): void {
    this.mode = undefined
    this.element.hidden = true
    for (const { node } of this.#blocks.update([]).removed) this.#forgetWords(node)
    this.#unfolded.clear()
    this.#draw = () => {}
  }

  /** Puts together what is far from any change. */
  #fold(rows: Row[]): (Row | Row[])[] {
    const near = new Set<number>()
    rows.forEach(({ isChanged }, i) => {
      if (isChanged) for (let j = i - AROUND; j <= i + AROUND; j++) near.add(j)
    })
    const parts: (Row | Row[])[] = []
    let far: Row[] = []
    const add = () => {
      // A button takes as much room as one of them.
      if (far.length > 1) parts.push(far)
      else parts.push(...far)
      far = []
    }
    rows.forEach((row, i) => {
      if (!near.has(i) && !this.#unfolded.has(row.now!.code)) return far.push(row)
      add()
      return parts.push(row)
    })
    add()
    return parts
  }

  #foldBlock(rows: Row[]): Block {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'compare-fold ui'
    button.textContent = text('compareSame', String(rows.length))
    const codes = rows.map(({ now }) => now!.code)
    button.addEventListener('click', () => {
      const before = button.previousElementSibling
      for (const code of codes) this.#unfolded.add(code)
      this.#draw()
      // The button is gone, and the next key goes on from here.
      const first = (before?.nextElementSibling ?? this.#list.querySelector('.compare-row')) as
        HTMLElement | undefined
      if (!first) return
      first.tabIndex = -1
      first.focus({ preventScroll: true })
    })
    return { key: `fold ${codeOf(codes.join())}`, node: button, lines: [] }
  }

  /** Colors the words that are different, once the features are done with the row. */
  #markWords(row: Element): void {
    this.#forgetWords(row)
    if ((row as HTMLElement).dataset.kind !== 'changed') return
    const [old, now] = [...row.querySelectorAll('.compare-cell')].map((cell) => new PageText(cell))
    if (!old || !now || old.text === now.text) return
    const ranges: [Highlight, Range][] = []
    let [i, j] = [0, 0]
    for (const [kind, { length }] of compareWords(old.text, now.text)) {
      if (kind === 'old') ranges.push([this.#gone, old.range(i, i + length)])
      if (kind === 'new') ranges.push([this.#added, now.range(j, j + length)])
      if (kind !== 'new') i += length
      if (kind !== 'old') j += length
    }
    for (const [highlight, range] of ranges) highlight.add(range)
    this.#ranges.set(row, ranges)
  }

  #forgetWords(row: Node): void {
    for (const [highlight, range] of this.#ranges.get(row) ?? []) highlight.delete(range)
    this.#ranges.delete(row)
  }
}

const timeOf = ({ isChanged, time = NaN }: Row): string =>
  isChanged && !Number.isNaN(time) ? text('changedAt', nameTime(time)) : ''

function rowBlock(
  { old, now, isChanged }: Row,
  pictures: { old: Codes; now: Codes },
  time: string,
): Block {
  const kind = !isChanged ? 'same' : !old ? 'new' : !now ? 'gone' : 'changed'
  const codes = [old, now].map((said, i) => {
    const known = i === 0 ? pictures.old : pictures.now
    return said && [said.code, ...said.files.map((file) => known[file] ?? '?')].join()
  })
  const row = document.createElement('div')
  row.className = 'compare-row'
  row.dataset.kind = kind
  if (time) {
    const label = document.createElement('div')
    label.className = 'compare-time'
    label.textContent = time
    row.append(label)
  }
  const { old: before, now: after } = pictures
  row.append(
    isChanged ? cell('Old', before, after, old) : cell('Old', after, after, now),
    cell('Now', after, after, now),
  )
  // A change must not hide in something closed.
  if (isChanged) for (const details of row.querySelectorAll('details')) details.open = true
  return { key: `${kind} ${time} ${codes.join('>')}`, node: row, lines: [] }
}

function cell(side: 'Old' | 'Now', codes: Codes, now: Codes, said?: Said): HTMLElement {
  const element = document.createElement('div')
  element.className = `compare-cell compare-${side.toLowerCase()}`
  if (!said) return element
  element.role = 'group'
  element.setAttribute('aria-label', text(`compare${side}`))
  if (!said.html) {
    element.textContent = text('compareCut')
    return element
  }
  // It has been in memory, so clean it again.
  const content = sanitize(said.html)
  // The document itself, which is only hidden, has the same ones.
  for (const named of content.querySelectorAll('[id]')) named.removeAttribute('id')
  choosePictures(content, codes, now)
  element.append(content)
  return element
}

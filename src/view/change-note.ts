import { compareWords } from './diff'
import { type Codes, showKept } from './kept-picture'
import type { Said } from './passages'
import { nameTime } from './times'

const message = (name: string, value?: string) => chrome.i18n.getMessage(name, value)

/** What a change was: the passage before and after it, without one when there was nothing. */
export interface Change {
  old?: Said
  now?: Said
  /** When the file was changed, if that is known. */
  time: number
  /** What was there before is not known. */
  isCut: boolean
}

/** Tells what a passage said before, beside it. */
export class ChangeNote {
  readonly element = document.createElement('div')
  /** What it is about while it is shown. */
  place: Element | undefined

  constructor() {
    this.element.className = 'change-note ui'
    this.element.role = 'note'
    this.element.hidden = true
    addEventListener('keydown', ({ key }) => {
      if (key === 'Escape') this.hide()
    })
    addEventListener('scroll', () => this.hide(), { passive: true })
  }

  show(place: Element, changes: Change[], pictures: { old: Codes; now: Codes }): void {
    this.place = place
    this.element.replaceChildren(
      ...changes.flatMap((change) => [...describe(change), ...this.#oldPictures(change, pictures)]),
    )
    this.element.hidden = false
    this.#move()
  }

  /** The pictures that are gone from the page, or are others now. */
  #oldPictures({ old, now }: Change, pictures: { old: Codes; now: Codes }): HTMLElement[] {
    const isSame = (file: string) =>
      now?.files.includes(file) && pictures.old[file] === pictures.now[file]
    return (old?.files ?? []).flatMap((file) => {
      const code = pictures.old[file]
      if (!code || isSame(file)) return []
      const picture = document.createElement('p')
      picture.className = 'change-picture'
      const image = new Image()
      // Only now does the note know how large it is.
      image.addEventListener('load', () => this.#move())
      picture.append(image)
      void showKept(image, code)
      return [picture]
    })
  }

  #move(): void {
    if (!this.place) return
    const { left, top, bottom } = this.place.getBoundingClientRect()
    const { offsetWidth, offsetHeight } = this.element
    // Above the passage, which then can be read beside it, or else below.
    const above = top - offsetHeight - 6
    const y = above >= 0 ? above : Math.min(bottom + 6, innerHeight - offsetHeight - 6)
    const x = Math.max(6, Math.min(left, innerWidth - offsetWidth - 6))
    this.element.style.translate = `${x}px ${Math.max(6, y)}px`
  }

  hide(): void {
    this.element.hidden = true
    this.place = undefined
  }
}

/** So many letters are shown around what is different. */
const AROUND = 40

/** Leaves out the middle of what is the same, or the end that has nothing different beside it. */
function shorten(text: string, isFirst: boolean, isLast: boolean): string {
  const [start, end] = [isFirst ? 0 : AROUND, isLast ? 0 : AROUND]
  if (text.length <= start + end + 2) return text
  return `${text.slice(0, start)}…${text.slice(text.length - end)}`
}

function describe({ old: before, now: after, time, isCut }: Change): HTMLElement[] {
  const [old, now] = [before?.text, after?.text]
  const kind = isCut
    ? undefined
    : old === undefined
      ? 'changeNew'
      : now === undefined
        ? 'changeGone'
        : old === now
          ? 'changeLook'
          : undefined
  const head = document.createElement('p')
  head.className = 'change-head'
  head.textContent = [
    Number.isNaN(time) ? '' : message('changedAt', nameTime(time)),
    kind ? message(kind) : '',
  ]
    .filter(Boolean)
    .join(' · ')
  // What is new, or only looks different, is there to see.
  if (isCut || old === undefined || old === now) return [head]
  const body = document.createElement('p')
  body.className = 'change-text'
  body.dir = 'auto'
  const pieces = compareWords(old, now ?? '')
  for (const [i, [kind, text]] of pieces.entries()) {
    if (kind === 'same') body.append(shorten(text, i === 0, i === pieces.length - 1))
    else {
      const piece = document.createElement(kind === 'old' ? 'del' : 'ins')
      piece.textContent = text
      body.append(piece)
    }
  }
  return [head, body]
}

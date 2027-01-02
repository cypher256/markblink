import { GONE, MARK } from '../changes'

const HEADING = ':is(h1, h2, h3, h4, h5, h6)[id]'

/** The headings of a document, next to the text, with the current one marked. */
export class Outline {
  readonly element = document.createElement('div')
  #headings: HTMLElement[] = []
  #links: HTMLAnchorElement[] = []

  constructor(private readonly article: HTMLElement) {
    this.element.className = 'outline'
    let waiting = false
    addEventListener(
      'scroll',
      () => {
        if (waiting) return
        waiting = true
        requestAnimationFrame(() => {
          waiting = false
          this.#markCurrent()
        })
      },
      { passive: true },
    )
    // When the text appears for the first time, and when its width or size changes.
    new ResizeObserver(() => this.#markCurrent()).observe(article)
  }

  update(): void {
    this.#headings = [...this.article.querySelectorAll<HTMLElement>(HEADING)]
    const levels = this.#headings.map(({ tagName }) => Number(tagName[1]))
    const top = Math.min(...levels)
    this.#links = this.#headings.map((heading, i) => {
      const link = document.createElement('a')
      link.href = `#${encodeURIComponent(heading.id)}`
      link.textContent = heading.textContent.trim()
      link.dir = 'auto'
      link.style.setProperty('--depth', String(levels[i]! - top))
      return link
    })
    if (this.#headings.length === 0) {
      const empty = document.createElement('p')
      empty.textContent = chrome.i18n.getMessage('outlineEmpty')
      this.element.replaceChildren(empty)
      return
    }
    const list = document.createElement('ul')
    for (const link of this.#links) list.appendChild(document.createElement('li')).append(link)
    this.element.replaceChildren(list)
    this.markChanges()
    this.#markCurrent()
  }

  /** Marks the headings with a change in the text below them, before the next heading. */
  markChanges(): void {
    for (const link of this.#links) delete link.dataset.changed
    let link = this.#links[0]
    if (!link) return
    let next = 0
    for (const element of this.article.querySelectorAll(`${HEADING}, [${MARK}], [${GONE}]`)) {
      const gone = element.getAttribute(GONE)
      // What was above a heading belongs to the one before.
      if (gone === 'before') link.dataset.changed ??= 'gone'
      if (element === this.#headings[next]) link = this.#links[next++]!
      if (gone === 'after') link.dataset.changed ??= 'gone'
      if (element.hasAttribute(MARK)) link.dataset.changed = 'new'
    }
  }

  #markCurrent(): void {
    if (this.article.offsetHeight === 0) return
    // The last heading above this line is the one being read. Headings are in order, so halve.
    const line = 120
    let low = 0
    let high = this.#headings.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (this.#headings[middle]!.getBoundingClientRect().top <= line) low = middle + 1
      else high = middle
    }
    const current = this.#links[Math.max(low - 1, 0)]
    if (!current || current.ariaCurrent) return
    for (const link of this.#links) link.ariaCurrent = link === current ? 'true' : null
    // Not `scrollIntoView`, which would also move the text.
    const scroller = this.element.parentElement
    if (!scroller) return
    const { top, bottom, height } = scroller.getBoundingClientRect()
    const link = current.getBoundingClientRect()
    if (link.top < top || link.bottom > bottom) scroller.scrollTop += link.top - top - height / 2
  }
}

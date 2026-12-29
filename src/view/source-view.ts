import { type Fence, nextFence, readLine } from './source-lines'

const LINES = 100

interface Part {
  lines: string[]
  /** The code block that is open where the part begins. */
  open: Fence | null
  element: HTMLElement
}

/**
 * The Markdown of the document, with colors and line numbers. All of the text is there at once, to
 * search and to copy, but only the parts near the window get their lines and colors.
 */
export class SourceView {
  readonly element = document.createElement('pre')
  #parts: Part[] = []
  readonly #observer = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        const part = isIntersecting && this.#parts.find(({ element }) => element === target)
        if (!part) continue
        this.#observer.unobserve(target)
        color(part)
      }
    },
    { rootMargin: '100% 0px' },
  )

  constructor() {
    this.element.className = 'source'
    this.element.hidden = true
  }

  /** Shows a text, and leaves the parts alone that are the same as before. */
  show(text: string): void {
    // Each line keeps the line break at its end, which the last one may not have.
    const lines = text.replace(/\r\n?/g, '\n').match(/[^\n]*\n|[^\n]+$/g) ?? ['']
    this.element.style.setProperty('--digits', String(String(lines.length).length))
    const before = this.#parts
    this.#parts = []
    let open: Fence | null = null
    for (let start = 0; start < lines.length; start += LINES) {
      const own = lines.slice(start, start + LINES)
      const old = before[this.#parts.length]
      if (old && isSame(old, own, open)) this.#parts.push(old)
      else this.#parts.push(this.#build(own, open, start))
      for (const line of own) open = nextFence(line.replace('\n', ''), open)
    }
    const kept = new Set(this.#parts)
    for (const part of before) if (!kept.has(part)) this.#observer.unobserve(part.element)
    this.element.replaceChildren(...this.#parts.map(({ element }) => element))
    this.element.hidden = false
  }

  hide(): void {
    this.element.hidden = true
    this.#observer.disconnect()
    this.#parts = []
    this.element.replaceChildren()
  }

  #build(lines: string[], open: Fence | null, start: number): Part {
    const element = document.createElement('div')
    element.className = 'lines'
    element.style.setProperty('--start', String(start))
    element.style.setProperty('--count', String(lines.length))
    element.textContent = lines.join('')
    this.#observer.observe(element)
    return { lines, open, element }
  }
}

const isSame = (part: Part, lines: string[], open: Fence | null) =>
  part.open?.character === open?.character &&
  part.open?.length === open?.length &&
  part.lines.length === lines.length &&
  part.lines.every((line, i) => line === lines[i])

function color({ lines, open, element }: Part): void {
  const rows = lines.map((whole) => {
    const line = whole.replace('\n', '')
    const row = document.createElement('span')
    row.className = 'line'
    for (const [kind, text] of readLine(line, open)) {
      if (kind) {
        const span = document.createElement('span')
        span.className = `md-${kind}`
        span.textContent = text
        row.append(span)
      } else row.append(text)
    }
    open = nextFence(line, open)
    if (whole !== line) row.append('\n')
    return row
  })
  element.replaceChildren(...rows)
}

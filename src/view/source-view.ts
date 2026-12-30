import { loadPart } from '../parts'
import { type Fence, nextFence, readLine } from './source-lines'

const LINES = 100
/** Beyond this, colors cost more time than they are worth. */
const MAX_LENGTH = 200_000

interface Part {
  lines: string[]
  /** The code block that is open where the part begins. */
  open: Fence | null
  element: HTMLElement
}

/**
 * The Markdown of the document, or a file in another language, with colors and line numbers. All of the text is there at once, to
 * search and to copy, but only the parts near the window get their lines and colors.
 */
export class SourceView {
  readonly element = document.createElement('pre')
  #parts: Part[] = []
  /** The lines of another language than Markdown, as HTML, once they have colors. */
  #colored: string[] | undefined
  #turn = 0
  readonly #observer = new IntersectionObserver(
    (entries) => {
      for (const { isIntersecting, target } of entries) {
        const part = isIntersecting && this.#parts.find(({ element }) => element === target)
        if (!part) continue
        this.#observer.unobserve(target)
        this.#color(part)
      }
    },
    { rootMargin: '100% 0px' },
  )

  constructor() {
    this.element.className = 'source'
    this.element.hidden = true
  }

  /** Shows a text, and leaves the parts alone that are the same as before. */
  async show(text: string, language?: string): Promise<void> {
    const turn = ++this.#turn
    this.#colored = language === undefined ? undefined : []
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
      if (language !== undefined) continue
      for (const line of own) open = nextFence(line.replace('\n', ''), open)
    }
    const kept = new Set(this.#parts)
    for (const part of before) if (!kept.has(part)) this.#observer.unobserve(part.element)
    this.element.replaceChildren(...this.#parts.map(({ element }) => element))
    this.element.hidden = false
    if (language === undefined || text.length > MAX_LENGTH) return
    const highlight = await loadPart('code')
    const html = await highlight?.(lines.join(''), language)
    if (!html || turn !== this.#turn) return
    this.#colored = splitHtml(html)
    for (const part of this.#parts) if (part.element.firstElementChild) this.#color(part)
  }

  hide(): void {
    this.#turn++
    this.element.hidden = true
    this.#observer.disconnect()
    this.#parts = []
    this.element.replaceChildren()
  }

  #color(part: Part): void {
    if (!this.#colored) return color(part)
    const start = this.#parts.indexOf(part) * LINES
    const rows = part.lines.map((whole, i) => {
      const row = document.createElement('span')
      row.className = 'line'
      const html = this.#colored![start + i]
      if (html === undefined) row.append(whole)
      else {
        row.innerHTML = html
        if (whole.endsWith('\n')) row.append('\n')
      }
      return row
    })
    part.element.replaceChildren(...rows)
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

/** Cuts colored code into lines. A color that goes on in the next line begins there again. */
export function splitHtml(html: string): string[] {
  const lines: string[] = []
  const open: string[] = []
  let line = ''
  for (const piece of html.split(/(<[^>]*>|\n)/)) {
    if (piece === '\n') {
      lines.push(line + '</span>'.repeat(open.length))
      line = open.join('')
      continue
    }
    line += piece
    if (piece === '</span>') open.pop()
    else if (piece.startsWith('<')) open.push(piece)
  }
  return [...lines, line]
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

import { request } from '../messages'

const withoutQuery = (address: string) => address.split(/[?#]/, 1)[0]!

/** The local file that a picture shows, or tries to show. */
const fileOf = ({ currentSrc, src }: HTMLImageElement) => {
  const address = currentSrc || src
  return address.startsWith('file:') ? withoutQuery(address) : undefined
}

/**
 * Follows the local pictures in the document. An AI may write the text first and draw its pictures
 * later, or draw them again under the same name, which changes nothing in the text.
 */
export class Pictures {
  /** When the files were changed that are shown. `null` for one that is not there. */
  readonly #shown = new Map<string, string | null>()
  #next = 0
  #isLooking = false

  constructor(private readonly article: HTMLElement) {}

  /** Looks at one picture each time, so that a document with many of them takes no more work. */
  async look(): Promise<void> {
    const pictures = [...this.article.querySelectorAll('img')].filter(fileOf)
    // One file may be shown more than once.
    const files = [...new Set(pictures.map((picture) => fileOf(picture)!))]
    if (this.#isLooking || files.length === 0) return
    this.#isLooking = true
    const file = files[this.#next++ % files.length]!
    const modified = await request('modified', { url: file })
    const isFirst = !this.#shown.has(file)
    const isBroken = pictures.some(
      (picture) => fileOf(picture) === file && picture.complete && picture.naturalWidth === 0,
    )
    const isNew = isFirst ? isBroken : this.#shown.get(file) !== modified
    if (modified !== null && isNew) await this.#show(file)
    // Times have whole seconds, and the picture may still be on its way, so look at it again.
    const isFresh = modified !== null && Math.abs(Date.now() - Date.parse(modified)) < 3000
    this.#shown.set(file, isFresh ? '' : modified)
    this.#isLooking = false
  }

  async #show(file: string): Promise<void> {
    // Chrome would show again what it has already read.
    const query = `?${Date.now()}`
    const next = new Image()
    next.src = file + query
    try {
      // Only then does it take the place of the old one, so that nothing flickers.
      await next.decode()
    } catch {
      // Not a picture, or not yet.
      return
    }
    /** Changes the address of this file, and leaves all others as they are. */
    const renew = (address: string) =>
      URL.canParse(address, document.baseURI) &&
      withoutQuery(new URL(address, document.baseURI).href) === file
        ? withoutQuery(address) + query
        : address
    for (const picture of this.article.querySelectorAll('img')) {
      if (fileOf(picture) !== file) continue
      const sources = picture.closest('picture')?.querySelectorAll('source') ?? []
      for (const one of [picture, ...sources]) {
        const list = one.getAttribute('srcset')
        // The addresses in it may have a size behind them.
        if (list)
          one.setAttribute(
            'srcset',
            list.replace(/(?<=^|,)\s*[^\s,]+/g, (part) => renew(part.trim())),
          )
      }
      const address = picture.getAttribute('src')
      if (address) picture.setAttribute('src', renew(address))
    }
  }
}

import { request } from '../messages'
import { fileOf, renew } from './picture-files'

/** Which picture a file has: a code for what is in it, empty when it cannot be shown. */
export interface Picture {
  code: string
  /** When the file was changed. */
  time: number
}

/**
 * Follows the local pictures in the document. An AI may write the text first and draw its pictures
 * later, or draw them again under the same name, which changes nothing in the text.
 */
export class Pictures {
  /** When the files were changed that are shown. `null` for one that is not there. */
  readonly #shown = new Map<string, string | null>()
  readonly #codes = new Map<string, string>()
  #next = 0
  #looking: Promise<void> | undefined

  constructor(
    private readonly article: HTMLElement,
    /** Hears which pictures are on the page, as soon as that is known or has changed. */
    private readonly found: (pictures: Map<string, Picture>) => void,
  ) {}

  /**
   * Looks at one picture each time, so that a document with many of them takes no more work. The
   * first time, it looks at all of them, which may take longer than until the next call.
   */
  look(): Promise<void> {
    this.#looking ??= this.#look().finally(() => (this.#looking = undefined))
    return this.#looking
  }

  async #look(): Promise<void> {
    // One file may be shown more than once.
    const files = [...new Set(this.#all().flatMap((picture) => fileOf(picture) ?? []))]
    if (files.length === 0) return
    // At first all of them, or else nobody knows later what was there before.
    const first = files.filter((file) => !this.#shown.has(file))
    const found = new Map<string, Picture>()
    for (const file of first.length > 0 ? first : [files[this.#next++ % files.length]!]) {
      // Another tab may know more by now. The rest can wait until the reader comes back.
      if (document.hidden) break
      const picture = await this.#lookAt(file)
      if (picture) found.set(file, picture)
    }
    if (found.size > 0) this.found(found)
  }

  #all(): HTMLImageElement[] {
    return [...this.article.querySelectorAll('img')]
  }

  /** Answers with the picture that is shown from now on, if it is another one. */
  async #lookAt(file: string): Promise<Picture | undefined> {
    const modified = await request('modified', { url: file })
    const isFirst = !this.#shown.has(file)
    if (!isFirst && this.#shown.get(file) === modified) return
    // Times have whole seconds, and the picture may still be on its way, so look at it again.
    const isFresh = modified !== null && Math.abs(Date.now() - Date.parse(modified)) < 3000
    this.#shown.set(file, isFresh ? '' : modified)
    const code = modified === null ? null : await request('keepPicture', { url: file })
    // The page goes on showing one that is gone.
    if (code === null && !isFirst) return
    const picture = { code: code ?? '', time: Date.parse(modified ?? '') }
    if (this.#codes.get(file) === picture.code) return
    const isBroken = this.#all().some(
      (one) => fileOf(one) === file && one.complete && one.naturalWidth === 0,
    )
    if (code && (!isFirst || isBroken) && !(await this.#show(file))) {
      // Not a picture, or not yet.
      if (!isFirst) return
      picture.code = ''
    }
    this.#codes.set(file, picture.code)
    return picture
  }

  /** Answers whether it can be shown. */
  async #show(file: string): Promise<boolean> {
    const query = `?${Date.now()}`
    const next = new Image()
    next.src = file + query
    try {
      // Only then does it take the place of the old one, so that nothing flickers.
      await next.decode()
    } catch {
      return false
    }
    for (const picture of this.#all()) if (fileOf(picture) === file) renew(picture, file, query)
    return true
  }
}

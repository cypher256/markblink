import { request } from '../messages'
import { Enhancer } from './enhancer'
import { decode } from './decode'
import { SourceView } from './source-view'

const PICTURE = /\.(?:a?png|avif|bmp|gif|ico|jpe?g|svg|webp)$/i
/** Chrome shows these in a frame as it does in a tab. */
const NATIVE = /\.(?:html?|m4a|mp3|mp4|ogg|pdf|wav|webm|xhtml)$/i
/** What is written as text, and shown as something else. */
const WRITTEN = /\.(?:svg|x?html?)$/i

/**
 * A web page may do in the frame what it may do in a tab, but it must not take the place of the page
 * around it. Local files are strangers to each other, so it cannot look at that page either.
 */
const PAGE = /\.x?html?$/i
const ALLOWED =
  'allow-downloads allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts'

const INTERVAL = 700

/** A file that is not Markdown, in the place of the document. */
export class FilePane {
  readonly element = document.createElement('main')
  readonly #source = new SourceView()
  readonly #enhancer = new Enhancer(this.element, () => {})
  #url: string | undefined
  #asText = false
  #modified: string | null = null
  /** It was saved a moment ago, and may have been saved again since. */
  #isFresh = false
  #text: string | null = null
  #timer = 0
  /** Goes up with each file and each look at it, so that a late answer for the one before is dropped. */
  #turn = 0

  constructor() {
    this.element.className = 'file-pane'
    this.element.hidden = true
    document.addEventListener('visibilitychange', () => void this.#follow())
  }

  /** The file that is shown, if there is one. */
  get url(): string | undefined {
    return this.#url
  }

  /** Whether the file can be shown both as what it is and as text. */
  get isWritten(): boolean {
    return this.#url !== undefined && WRITTEN.test(pathOf(this.#url))
  }

  get isText(): boolean {
    return this.#asText
  }

  /** Shows a file, or its text. */
  async show(url: string, asText = false): Promise<void> {
    this.hide()
    const turn = this.#turn
    this.#url = url
    this.#asText = asText
    this.element.hidden = false
    // Asked first, so that a change while the file is read is seen as one.
    const modified = request('modified', { url })
    const drawn = this.#draw(url)
    const time = await modified
    await drawn
    if (turn !== this.#turn) return
    this.#remember(time)
    void this.#follow()
  }

  hide(): void {
    clearTimeout(this.#timer)
    this.#turn++
    this.#url = undefined
    this.#text = null
    this.#modified = null
    this.#source.hide()
    this.element.hidden = true
    // Stops a video, too.
    this.element.replaceChildren()
  }

  async #draw(url: string): Promise<void> {
    const path = pathOf(url)
    // Chrome would show again what it has already read.
    const fresh = `${url}?${Date.now()}`
    if (!this.#asText && PICTURE.test(path)) {
      const image = document.createElement('img')
      image.src = fresh
      image.alt = nameOf(url)
      const article = document.createElement('article')
      article.className = 'markblink'
      article.append(image)
      this.element.replaceChildren(article)
      this.#enhancer.add([image])
    } else if (!this.#asText && NATIVE.test(path)) {
      // A page that loads itself again keeps its place, which a new frame would lose.
      if (PAGE.test(path) && this.element.querySelector('iframe')) {
        const turn = this.#turn
        if ((await request('again', { url })) || turn !== this.#turn) return
      }
      const frame = document.createElement('iframe')
      if (PAGE.test(path)) frame.setAttribute('sandbox', ALLOWED)
      frame.src = fresh
      frame.title = nameOf(url)
      this.element.replaceChildren(frame)
    } else {
      const turn = this.#turn
      const text = await request('text', { url })
      if (turn !== this.#turn) return
      if (text === null) return this.#refuse()
      if (text === this.#text) return
      this.#text = text
      if (!this.#source.element.isConnected) this.element.replaceChildren(this.#source.element)
      await this.#source.show(text, languageOf(path))
    }
  }

  #refuse(): void {
    // A file that is being saved cannot be read for a moment.
    if (this.#text !== null) return
    const message = document.createElement('p')
    message.className = 'file-refused'
    message.textContent = chrome.i18n.getMessage('fileRefused')
    this.element.replaceChildren(message)
  }

  /** Only what is on the page. What was dropped is read again. */
  #remember(modified: string | null): void {
    this.#modified = modified
    this.#isFresh = isFresh(modified)
  }

  /** Shows the file again each time it is saved. */
  async #follow(): Promise<void> {
    clearTimeout(this.#timer)
    const url = this.#url
    if (!url || document.hidden) return
    const turn = ++this.#turn
    const now = await request('modified', { url })
    if (turn !== this.#turn) return
    // Times have whole seconds. Text can be compared, and the rest is shown once more in the end.
    const again = this.#isFresh && (this.#text !== null || !isFresh(now))
    if (now !== null && (now !== this.#modified || again)) {
      await this.#draw(url)
      if (turn !== this.#turn) return
      this.#remember(now)
    }
    clearTimeout(this.#timer)
    this.#timer = window.setTimeout(() => void this.#follow(), INTERVAL)
  }
}

const isFresh = (modified: string | null) =>
  modified !== null && Date.now() - Date.parse(modified) < 3000

const pathOf = (url: string) => decode(new URL(url).pathname)
export const nameOf = (url: string) => pathOf(url).split('/').at(-1)!

/** The ending of the name, or all of it: `ts`, `makefile`. */
const languageOf = (path: string) => path.split('/').at(-1)!.split('.').at(-1)!.toLowerCase()

import {
  type FoundLayout,
  type Layout,
  placesOf,
  saveForAll,
  saveForFolder,
  saveForPage,
} from '../layout'

/** Remembers the layout of the document in the page a moment after it changes. */
export class LayoutKeeper {
  #timer = 0
  #saving = 0
  #missed = false

  constructor(
    private found: FoundLayout,
    /** The sidebar was open before this document, and only the reader closes it. */
    private staysOpen: boolean,
    /** Called when another tab saved something while a change made here had to be saved. */
    private readonly missed: () => Promise<void>,
  ) {
    addEventListener('pagehide', () => {
      if (this.#timer) void this.#savePage()
    })
  }

  get layout(): Layout {
    return this.found.layout
  }

  /** Whether the sidebar is open, which may differ from what the document remembers. */
  get isOpen(): boolean {
    return this.staysOpen || this.layout.sidebar
  }

  /** Takes over what another tab saved, unless a change made here still has to be saved. */
  follow(found: FoundLayout, isFirst = false): void {
    this.#missed = this.#timer !== 0 || this.#saving > 0
    if (this.#missed) return
    if (!isFirst && found.layout.sidebar !== this.layout.sidebar) this.staysOpen = false
    this.found = found
  }

  change(changes: Partial<Layout>): void {
    if (changes.sidebar !== undefined) this.staysOpen = false
    this.found = { ...this.found, layout: { ...this.layout, ...changes } }
    clearTimeout(this.#timer)
    this.#timer = window.setTimeout(() => void this.#savePage(), 400)
  }

  /** For the folder of the document, or for one around it. */
  async useForFolder(folder = placesOf(location.href)[1]!): Promise<void> {
    this.#useAround()
    await this.#save(Promise.all([saveForFolder(folder, this.layout), this.#savePage()]))
  }

  async useForAll(): Promise<void> {
    this.#useAround()
    await this.#save(saveForAll(this.layout))
  }

  /** What the reader sees now is what the documents around this one get. */
  #useAround(): void {
    const layout = { ...this.layout, sidebar: this.isOpen }
    this.found = { layout, around: layout }
    this.staysOpen = false
  }

  #savePage(): Promise<unknown> {
    return this.#save(saveForPage(location.href, this.layout, this.found.around))
  }

  async #save(saving: Promise<unknown>): Promise<void> {
    clearTimeout(this.#timer)
    this.#timer = 0
    this.#saving++
    try {
      await saving
    } finally {
      this.#saving--
    }
    if (!this.#missed || this.#timer || this.#saving) return
    this.#missed = false
    void this.missed()
  }
}

import { type FoundLayout, type Layout, saveForAll, saveForFolder, saveForPage } from '../layout'

/** Remembers the layout of the document in the page a moment after it changes. */
export class LayoutKeeper {
  #timer = 0
  #saving = 0
  #missed = false

  constructor(
    private found: FoundLayout,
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

  /** Takes over what another tab saved, unless a change made here still has to be saved. */
  follow(found: FoundLayout): void {
    this.#missed = this.#timer !== 0 || this.#saving > 0
    if (!this.#missed) this.found = found
  }

  change(changes: Partial<Layout>): void {
    this.found = { ...this.found, layout: { ...this.layout, ...changes } }
    clearTimeout(this.#timer)
    this.#timer = window.setTimeout(() => void this.#savePage(), 400)
  }

  async useForFolder(): Promise<void> {
    const { layout, aroundFolder } = this.found
    this.found = { ...this.found, around: layout }
    await this.#save(saveForFolder(location.href, layout, aroundFolder))
  }

  /** The page keeps its own layout when a folder has another one than all documents now have. */
  async useForAll(): Promise<void> {
    await this.#save(Promise.all([saveForAll(this.layout), this.#savePage()]))
    // Knowing what is around it now, the page may need nothing of its own any more.
    await this.missed()
    await this.#savePage()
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

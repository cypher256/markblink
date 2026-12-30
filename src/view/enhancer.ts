import { features } from '../features'
import { blocksFrom } from './blocks'

/** How long to work before the page may react to the reader again. */
const SLICE = 8
const CHUNK = 20

/**
 * Lets the features work on blocks without making the reader wait: first on what is on the screen,
 * then on the rest, only while nothing else is going on.
 *
 * It looks up what is on the screen each time. Watching each block of a long document would cost
 * more on every frame than the work itself.
 */
export class Enhancer {
  readonly #waiting = new Set<Element>()
  #running: Promise<void> | undefined
  #hurry = false

  constructor(
    private readonly container: HTMLElement,
    /** Hears about the blocks that the features have worked on. */
    private readonly finished: (blocks: Element[]) => void,
  ) {}

  add(blocks: Element[]): void {
    for (const block of blocks) this.#waiting.add(block)
    void this.#start()
  }

  /** Works on one block before all others. */
  async hurry(block: Element): Promise<void> {
    if (!this.#waiting.delete(block)) return
    await enhance([block])
    this.finished([block])
  }

  /** Works without a break, and resolves when nothing is left to do. */
  async finish(): Promise<void> {
    this.#hurry = true
    await this.#start()
    this.#hurry = false
  }

  #start(): Promise<void> {
    this.#running ??= this.#run().finally(() => (this.#running = undefined))
    return this.#running
  }

  async #run(): Promise<void> {
    // Let the text appear first. In a tab in the background, this waits until the reader comes.
    await nextFrame()
    while (this.#waiting.size > 0) {
      const near = this.#findNear()
      if (near.length === 0 && !this.#hurry) await idle()
      const start = performance.now()
      do {
        const blocks = this.#take(near.length > 0 ? near.splice(0, CHUNK) : this.#waiting)
        await enhance(blocks)
        this.finished(blocks)
      } while (this.#waiting.size > 0 && performance.now() - start < SLICE)
      await new Promise((resolve) => setTimeout(resolve))
    }
  }

  /** The waiting blocks in the window, and those one window above and below it. */
  #findNear(): Element[] {
    const near: Element[] = []
    for (const block of blocksFrom(this.container, -innerHeight)) {
      if (block.getBoundingClientRect().top > innerHeight * 2) break
      if (this.#waiting.has(block)) near.push(block)
    }
    return near
  }

  #take(from: Iterable<Element>): Element[] {
    const blocks: Element[] = []
    for (const block of from) if (blocks.push(block) === CHUNK) break
    for (const block of blocks) this.#waiting.delete(block)
    // Removed again by a change of the file.
    return blocks.filter(({ isConnected }) => isConnected)
  }
}

/** Gives the page time to appear. */
export const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve)))

/** Waits until the page has nothing to do for the reader. */
const idle = () =>
  new Promise<void>((resolve) => requestIdleCallback(() => resolve(), { timeout: 500 }))

async function enhance(blocks: Element[]): Promise<void> {
  await Promise.all(
    features.map(async ({ name, enhance }) => {
      try {
        await enhance?.(blocks)
      } catch (error) {
        // One feature that fails must not take the others with it.
        console.error(`Markblink: ${name}`, error)
      }
    }),
  )
}

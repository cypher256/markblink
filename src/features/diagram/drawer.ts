import { request } from '../../messages'
import type { Answer, Order } from './worker'

export type Script = 'graphviz' | 'plantuml'

/** In milliseconds. Nobody waits longer for a diagram, and some would take hours. */
const PATIENCE = 10_000

/** Draws one diagram after the other in a worker, and starts a new one after anything went wrong. */
export class Drawer {
  #scripts: Promise<string> | undefined
  #worker: Worker | undefined
  #last: Promise<unknown> = Promise.resolve()

  constructor(private readonly names: Script[]) {}

  /** Answers with nothing where the page may have no workers, as some websites demand. */
  draw(order: Order): Promise<string | undefined> {
    const drawing = this.#last.then(() => this.#draw(order))
    this.#last = drawing.catch(() => {})
    return drawing
  }

  async #draw(order: Order): Promise<string | undefined> {
    this.#scripts ??= this.#load()
    this.#worker ??= new Worker(await this.#scripts)
    const worker = this.#worker
    const answer = await new Promise<Answer | undefined>((resolve) => {
      const timer = setTimeout(() => resolve({ error: 'This takes too long.' }), PATIENCE)
      const end = (answer?: Answer) => {
        clearTimeout(timer)
        resolve(answer)
      }
      worker.onmessage = ({ data }: MessageEvent<Answer>) => end(data)
      worker.onerror = () => end()
      worker.postMessage(order)
    })
    if (answer && 'svg' in answer) return answer.svg
    // A library that has failed may not work any more.
    worker.terminate()
    this.#worker = undefined
    if (answer) throw new Error(answer.error)
  }

  async #load(): Promise<string> {
    const texts = await Promise.all(this.names.map((name) => request('script', { name })))
    return URL.createObjectURL(new Blob(texts.flatMap((text) => [text ?? '', '\n'])))
  }
}

export interface Order {
  source: string
  isDark: boolean
}

export type Answer = { svg: string } | { error: string }

/** Answers each order from the page. Large libraries draw in a worker, so that the page goes on. */
export function serve(draw: (order: Order) => Promise<string>): void {
  // The script that is loaded last does all of it.
  globalThis.onmessage = async ({ data }: MessageEvent<Order>) => {
    let answer: Answer
    try {
      answer = { svg: await draw(data) }
    } catch (error) {
      answer = { error: error instanceof Error ? error.message : String(error) }
    }
    ;(postMessage as (answer: Answer) => void)(answer)
  }
}

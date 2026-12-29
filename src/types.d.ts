declare module '*.css'

/** What the background uses of the event. TypeScript has it only without the types of pages. */
interface FetchEvent {
  readonly request: Request
  respondWith(response: Promise<Response>): void
}

declare module 'markdown-it-emoji' {
  import type { MarkdownIt } from 'markdown-it'
  export function full(md: MarkdownIt, options?: { shortcuts?: Record<string, string> }): void
}

declare module 'markdown-it-footnote' {
  import type { MarkdownIt } from 'markdown-it'
  export default function footnote(md: MarkdownIt): void
}

declare module 'markdown-it-mark' {
  import type { MarkdownIt } from 'markdown-it'
  export default function mark(md: MarkdownIt): void
}

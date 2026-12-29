import type { MarkdownIt } from 'markdown-it'

/**
 * One thing the viewer can do with a document. Add a feature by writing a file with one of these
 * and listing it in `index.ts`. The rest of the viewer does not know about single features.
 */
export interface Feature {
  name: string
  /** Only documents with this in their text need the syntax, which takes a while to prepare. */
  sign?: RegExp
  /** Extends the Markdown syntax. Runs without a browser. */
  syntax?: (md: MarkdownIt) => void
  /**
   * Does what is possible at once, before the first blocks are shown. It must not take long or wait
   * for anything outside the page, and `enhance` is still called for the same blocks.
   */
  early?: (blocks: Element[]) => Promise<void>
  /**
   * Improves blocks of the document after they are on the page. Called again only for the blocks
   * that change when the file is reloaded. Must do nothing, and load nothing, when the blocks do
   * not use the feature.
   */
  enhance?: (blocks: Element[]) => void | Promise<void>
}

/** Finds elements in blocks, including the blocks themselves. */
export function findAll<E extends Element = HTMLElement>(blocks: Element[], selector: string): E[] {
  return blocks.flatMap((block) => [
    ...(block.matches(selector) ? [block as E] : []),
    ...block.querySelectorAll<E>(selector),
  ])
}

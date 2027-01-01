import MarkdownIt, { type Token } from 'markdown-it'
import footnote from 'markdown-it-footnote'
import { features } from '../features'
import { alert, type AlertTitles } from './syntax/alert'
import { eastAsianBreaks } from './syntax/east-asian-breaks'
import { lines } from './syntax/lines'
import { taskList } from './syntax/task-list'

export interface RenderOptions {
  alertTitles: AlertTitles
}

export interface Part {
  html: string
  /** This only shows the beginning of something long. The next part begins the text again. */
  preview?: true
}

/** Few enough to be ready at once, and enough to fill any window. */
const FIRST_BLOCKS = 80
const MORE_BLOCKS = 1500
/** More rows than fit into any window. */
const FIRST_ROWS = 80
/** Reading a text that is longer than this takes long enough to be noticed. */
const LONG_TEXT = 50_000
/** Enough letters to fill any window. */
const FIRST_LETTERS = 20_000

/**
 * Turns Markdown into HTML. Works without a browser.
 *
 * The result comes in parts, and each part is made only when it is asked for, so that the beginning
 * of a long document can be shown before the rest is ready. It can contain any HTML written in the
 * document. Pass each part through `sanitize` before showing it.
 */
export function* renderMarkdown(
  text: string,
  { alertTitles }: RenderOptions,
): Generator<Part, void> {
  const md = new MarkdownIt({ html: true, linkify: true })
  // Link full addresses only. Otherwise names such as README.md become links to websites.
  md.linkify.set({ fuzzyLink: false, fuzzyEmail: false })
  md.use(footnote).use(taskList).use(alert, alertTitles).use(eastAsianBreaks).use(lines)
  for (const { sign, syntax } of features) if (!sign || sign.test(text)) syntax?.(md)

  const start = cutBeginning(text)
  if (start) yield { html: md.render(start), preview: true }
  const env = {}
  const parts = split(md.parse(text, env))
  const beginning = shorten(parts[0]!)
  if (beginning) yield { html: md.renderer.render(beginning, md.options, env), preview: true }
  for (const part of parts) yield { html: md.renderer.render(part, md.options, env) }
}

/** The beginning of a long text, or `null` when it may look different without the rest. */
function cutBeginning(text: string): string | null {
  if (text.length < LONG_TEXT) return null
  const end = text.lastIndexOf('\n\n', FIRST_LETTERS)
  // Addresses of links and footnotes may be written anywhere below.
  return end > 0 && !/^ {0,3}\[[^\]\n]+\]:/m.test(text.slice(end)) ? text.slice(0, end) : null
}

/** Splits between top level blocks. */
function split(tokens: Token[]): Token[][] {
  // An HTML element may begin in one block and end in another, so keep those documents whole.
  if (tokens.some(({ type }) => type === 'html_block')) return [tokens]
  const parts: Token[][] = []
  let start = 0
  let blocks = 0
  let depth = 0
  tokens.forEach(({ nesting }, i) => {
    depth += nesting
    if (depth > 0) return
    blocks++
    if (blocks < (parts.length === 0 ? FIRST_BLOCKS : MORE_BLOCKS)) return
    parts.push(tokens.slice(start, i + 1))
    start = i + 1
    blocks = 0
  })
  if (start < tokens.length || parts.length === 0) parts.push(tokens.slice(start))
  return parts
}

/** Leaves out the rows of tables and lists that are too long, or answers `null` if none is. */
function shorten(tokens: Token[]): Token[] | null {
  if (tokens.some(({ type }) => type === 'html_block')) return null
  let depth = 0
  let rows = 0
  let hidden = false
  const kept = tokens.filter(({ type, nesting }) => {
    if (nesting < 0) depth--
    if (depth === 0) rows = 0
    const isRow = (type === 'tr_open' && depth === 2) || (type === 'list_item_open' && depth === 1)
    if (isRow) hidden = ++rows > FIRST_ROWS
    const keep = !hidden
    const endsRow =
      (type === 'tr_close' && depth === 2) || (type === 'list_item_close' && depth === 1)
    if (endsRow) hidden = false
    if (nesting > 0) depth++
    return keep
  })
  return kept.length < tokens.length ? kept : null
}

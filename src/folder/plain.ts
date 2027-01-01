import { decodeHTMLStrict } from 'entities'
import { readWikiLink, WIKI } from './wiki'

/** No longer than Markdown allows for a name, so that many brackets cannot take forever. */
export const LABEL = String.raw`(?<!\\)\[((?:[^[\]\\]|\\[^]|\[(?:[^[\]\\]|\\[^]){0,999}\]){0,999})\]`
export const ADDRESS = String.raw`(?:<([^<>\n]*)>|((?:[^\s()\\]|\\[^]|\((?:[^\s()\\]|\\[^])*\))+))`

const SIGN = String.raw`\\([!-/:-@[-\x60{-~])`
const ENTITY = String.raw`&#?\w+;`
const ESCAPED = new RegExp(`${SIGN}|${ENTITY}`, 'g')
/** Code stays as it is. */
const CODE = String.raw`(?<!\x60)(\x60+)(?!\x60)(.+?)(?<!\x60)\1(?!\x60)`
/** A link, or a picture, which may be inside a link. */
const LINK = new RegExp(
  String.raw`${CODE}|!?${LABEL}(?:\(\s*${ADDRESS}[^)\n]*\)|\[[^\]\n]*\])`,
  'g',
)
const WIKI_LINK = new RegExp(`${CODE}|${WIKI}`, 'g')
const SIGNS = new RegExp(String.raw`${CODE}|${SIGN}|(${ENTITY})|<[^>\n]*>|[*\x60]`, 'g')

/** Letters that Markdown lets a writer spell out, such as `\*` and `&nbsp;`. */
export const unescape = (text: string) =>
  text.replace(ESCAPED, (whole, sign?: string) => sign ?? decodeHTMLStrict(whole))

const withoutLinks = (text: string) =>
  text.replace(LINK, (whole, _marks, _code, label?: string) => label ?? whole)

const withoutWikiLinks = (text: string) =>
  text.replace(WIKI_LINK, (whole, _marks, _code, target?: string, shown?: string) =>
    target ? readWikiLink(target, shown).shown : whole,
  )

/** About what a reader sees of a piece of Markdown. */
export const plain = (text: string) =>
  withoutLinks(withoutLinks(withoutWikiLinks(text)))
    .replace(
      SIGNS,
      (_, _marks, code?: string, sign?: string, entity?: string) =>
        code ?? sign ?? (entity ? decodeHTMLStrict(entity) : ''),
    )
    .trim()

/** More than a row can show, but not all of a line that may be as long as a book. */
const AROUND = 2000

/** The part of a line around a place in it, as a reader sees it. */
export const plainAround = (text: string, start: number, end: number, at: number) =>
  plain(text.slice(Math.max(start, at - AROUND), Math.min(end, at + AROUND)))

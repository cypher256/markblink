import { decode } from '../view/decode'
import { cut, type Found, type Hit, LINES, matcher } from './search'

/** Links in code, and in comments, are only examples. */
const CODE =
  /^[ \t>]*(?:[-*+][ \t]+|\d+[.)][ \t]+)?(`{3,}(?!`)|~{3,}(?!~)).*\n(?:(?![ \t>]*\1).*(?:\n|$))*(?:.*\n?)|(?<!`)(`+)(?!`)(?:(?!\n[ \t]*\n)[^])*?(?<!`)\2(?!`)|<!--(?:[^]*?-->|[^]*)/gm
/** No longer than Markdown allows for a name, so that many brackets cannot take forever. */
const LABEL = String.raw`(?<!\\)\[((?:[^[\]\\]|\\[^]|\[(?:[^[\]\\]|\\[^]){0,999}\]){0,999})\]`
const ADDRESS = String.raw`(?:<([^<>\n]*)>|((?:[^\s()\\]|\\[^]|\((?:[^\s()\\]|\\[^])*\))+))`
/** `[text](address)`, but not a picture. */
const INLINE = new RegExp(String.raw`(?<!!)${LABEL}\(\s*${ADDRESS}`, 'g')
/** `[name]: address`, and where the name is used. */
const DEFINITION = new RegExp(
  String.raw`^[ \t>]*\[(?!\^)((?:[^[\]\\]|\\[^])+)\]:\s*${ADDRESS}`,
  'gm',
)
const USE = new RegExp(String.raw`(?<!!)${LABEL}(?:\[([^[\]]*)\])?(?![(:[])`, 'g')
/** Only the beginning. A search for the end, too, would take forever where there is none. */
const HTML = /<a\s[^<>]*?\bhref\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)'|([^\s"'<>]+))[^<>]*>/gi

/** Names on a Mac may hold letters and their marks apart, and most disks ignore the case. */
const normalize = (address: string) => decode(address).normalize('NFC').toLowerCase()
const nameOf = (address: string) => address.slice(address.lastIndexOf('/') + 1)

/** A document must have this in it to link there. Most have not, which is quick to see. */
function traceOf(target: string): RegExp {
  const parts = decode(nameOf(target)).match(/[a-z0-9]+/gi) ?? ['']
  return new RegExp(parts.toSorted((a, b) => b.length - a.length)[0]!, 'i')
}

/** A link, or a picture, which may be inside a link. */
const MARKUP = new RegExp(String.raw`!?${LABEL}(?:\(\s*${ADDRESS}[^)\n]*\)|\[[^\]\n]*\])`, 'g')
const plain = (text: string) =>
  text
    .replace(MARKUP, '$1')
    .replace(MARKUP, '$1')
    .replace(/<[^>\n]*>|[*`]|\\(?=[^\w\s])/g, '')
    .trim()

/** The lines of a document with links to another one. */
export function findLinks(href: string, source: string, target: string): Found | undefined {
  if (href === target || !traceOf(target).test(source)) return
  const wanted = normalize(target)
  const name = nameOf(wanted)
  const leads = (address: string) => {
    const path = address
      .replace(/\\(?=[^\w\s])/g, '')
      .replace(/&amp;/g, '&')
      .split(/[?#]/, 1)[0]!
    if (nameOf(normalize(path)) !== name) return false
    return URL.canParse(path, href) && normalize(new URL(path, href).href) === wanted
  }
  // Everything stays in its place, and so do the lines.
  const text = source.replace(CODE, (code) => code.replace(/[^\n]/g, ' '))
  const links: { at: number; label: string }[] = []
  for (const { index, 1: label, 2: inner, 3: bare } of text.matchAll(INLINE))
    if (leads(inner ?? bare!)) links.push({ at: index, label: label! })
  for (const { index, 0: tag, 1: a, 2: b, 3: c } of text.matchAll(HTML)) {
    if (!leads(a ?? b ?? c!)) continue
    const from = index + tag.length
    links.push({ at: index, label: text.slice(from, from + 999).split('</', 1)[0]! })
  }
  const names = new Set<string>()
  const keyOf = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase()
  for (const { 1: label, 2: inner, 3: bare } of text.matchAll(DEFINITION))
    if (leads(inner ?? bare!)) names.add(keyOf(label!))
  if (names.size > 0)
    for (const { index, 1: label, 2: reference } of text.matchAll(USE))
      if (names.has(keyOf(reference || label!))) links.push({ at: index, label: label! })
  if (links.length === 0) return

  const hits: Hit[] = []
  let line = 0
  let start = 0
  for (const { at, label } of links.sort((a, b) => a.at - b.at)) {
    for (
      let end = text.indexOf('\n', start);
      end >= 0 && end < at;
      end = text.indexOf('\n', start)
    ) {
      start = end + 1
      line++
    }
    const word = plain(label).split('\n', 1)[0]!
    // One row is enough to get to the line.
    if (!word || hits.at(-1)?.line === line) continue
    const end = source.indexOf('\n', at)
    const row = plain(source.slice(start, end < 0 ? undefined : end))
    const whole = row.replace(/^(?:[>#|+-]+|\d+[.)])\s+/, '')
    const words = [word]
    const pattern = matcher(words)
    hits.push({ line, words, ...cut(whole.search(pattern) < 0 ? word : whole, pattern) })
  }
  return { href, hits: hits.slice(0, LINES), more: Math.max(0, hits.length - LINES) }
}

import { decode } from '../view/decode'
import { ADDRESS, LABEL, plain, plainAround, unescape } from './plain'
import { leadsTo, readWikiLink, WIKI } from './wiki'
import { cut, type Found, type Hit, LINES, matcher } from './search'

/** Links in code, and in comments, are only examples. */
const CODE =
  /^[ \t>]*(?:[-*+][ \t]+|\d+[.)][ \t]+)?(`{3,}(?!`)|~{3,}(?!~)).*\n(?:(?![ \t>]*\1).*(?:\n|$))*(?:.*\n?)|(?<!`)(`+)(?!`)(?:(?!\n[ \t]*\n)[^])*?(?<!`)\2(?!`)|<!--(?:[^]*?-->|[^]*)/gm
/** `[text](address)`, but not a picture. */
const INLINE = new RegExp(String.raw`(?<!!)${LABEL}\(\s*${ADDRESS}`, 'g')
/** `[name]: address`, and where the name is used. */
const DEFINITION = new RegExp(
  String.raw`^[ \t>]*\[(?!\^)((?:[^[\]\\]|\\[^])+)\]:\s*${ADDRESS}`,
  'gm',
)
const USE = new RegExp(String.raw`(?<!!)${LABEL}(?:\[([^[\]]*)\])?(?![(:[])`, 'g')
const WIKI_LINK = new RegExp(WIKI, 'g')
/** Only the beginning. A search for the end, too, would take forever where there is none. */
const HTML = /<a\s[^<>]*?\bhref\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)'|([^\s"'<>]+))[^<>]*>/gi

/** Names on a Mac may hold letters and their marks apart, and most disks ignore the case. */
const normalize = (address: string) => decode(address).normalize('NFC').toLowerCase()
const nameOf = (address: string) => address.slice(address.lastIndexOf('/') + 1)

/** A document must have this in it to link there. Most have not, which is quick to see. */
function traceOf(target: string): RegExp {
  const name = decode(nameOf(target))
  // Other letters may be written in several ways, and a wiki link needs no extension.
  const parts = name.replace(/\.[^.]*$/, '').match(/[a-z0-9]+/gi) ?? [
    String.raw`${/[a-z0-9]*$/i.exec(name)![0]}|\[\[`,
  ]
  return new RegExp(parts.toSorted((a, b) => b.length - a.length)[0]!, 'i')
}

/** The lines of a document with links to another one. */
export function findLinks(href: string, source: string, target: string): Found | undefined {
  if (href === target || !traceOf(target).test(source)) return
  const wanted = normalize(target)
  const name = nameOf(wanted)
  const leads = (address: string) => {
    const path = unescape(address).split(/[?#]/, 1)[0]!
    if (nameOf(normalize(path)) !== name) return false
    return URL.canParse(path, href) && normalize(new URL(path, href).href) === wanted
  }
  // Everything stays in its place, and so do the lines.
  const text = source.replace(CODE, (code) => code.replace(/[^\n]/g, ' '))
  const links: { at: number; label: string }[] = []
  // What is in brackets may be code, which is only in the source.
  const labelAt = (index: number, { length }: string) => source.slice(index + 1, index + 1 + length)
  for (const { index, 1: label, 2: inner, 3: bare } of text.matchAll(INLINE))
    if (leads(inner ?? bare!)) links.push({ at: index, label: labelAt(index, label!) })
  for (const { index, 0: tag, 1: a, 2: b, 3: c } of text.matchAll(HTML)) {
    if (!leads(a ?? b ?? c!)) continue
    const from = index + tag.length
    links.push({ at: index, label: source.slice(from, from + 999).split('</', 1)[0]! })
  }
  const names = new Set<string>()
  const keyOf = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase()
  const defined = new Set<string>()
  for (const { index, 0: whole, 1: label, 2: inner, 3: bare } of text.matchAll(DEFINITION)) {
    const key = keyOf(labelAt(index + whole.indexOf('['), label!))
    defined.add(key)
    if (leads(inner ?? bare!)) names.add(key)
  }
  for (const { index, 0: whole, 1: written, 2: shown } of text.matchAll(WIKI_LINK)) {
    const { name: wikiName } = readWikiLink(written!, shown)
    // Of several documents with one name, each has it in its list.
    if (wikiName && !defined.has(keyOf(written!)) && leadsTo(wikiName, href, target))
      links.push({ at: index, label: whole })
  }
  if (names.size > 0)
    for (const { index, 0: whole, 1: shown, 2: named } of text.matchAll(USE)) {
      const label = labelAt(index, shown!)
      const name = named ? labelAt(index + whole.lastIndexOf('['), named) : label
      if (names.has(keyOf(name))) links.push({ at: index, label })
    }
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
    const row = plainAround(source, start, end < 0 ? source.length : end, at)
    const whole = row.replace(/^(?:[>#|+-]+|\d+[.)])\s+|\s*\|$/g, '')
    const words = [word]
    const pattern = matcher(words)
    hits.push({ line, words, ...cut(whole.search(pattern) < 0 ? word : whole, pattern) })
  }
  return { href, hits: hits.slice(0, LINES), more: Math.max(0, hits.length - LINES) }
}

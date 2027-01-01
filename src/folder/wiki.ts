import { MARKDOWN_EXTENSION } from '../detect/detect'
import { decode } from '../view/decode'

/** `[[name]]` or `[[name|shown]]`, but not what Markdown reads as a link, and no `![[embed]]`. */
export const WIKI = String.raw`(?<!!)\[\[([^[\]|\n]{1,300}?)(?:\\?\|([^[\]\n]{1,300}))?\]\](?![([])`

export interface WikiLink {
  /** The document, as it is written: a name, or a path. Empty for a place in the same document. */
  name: string
  heading: string
  shown: string
}

export function readWikiLink(target: string, shown?: string): WikiLink {
  const [name, ...headings] = target.split('#').map((part) => part.trim()) as [string, ...string[]]
  return {
    name,
    heading: headings.at(-1) ?? '',
    shown: shown?.trim() || [name, ...headings].filter(Boolean).join(' > '),
  }
}

/** Names on a Mac may hold letters and their marks apart, and most disks ignore the case. */
const normalize = (path: string) =>
  path.normalize('NFC').toLowerCase().replace(MARKDOWN_EXTENSION, '')

/** The address that a name such as `../name` leads to, or nothing for other names. */
const addressOf = (name: string, from: string) =>
  /^\.\.?\//.test(name)
    ? new URL(name.split('/').map(encodeURIComponent).join('/'), from).href
    : undefined

/** Whether a name in a document may stand for another one. */
export function leadsTo(name: string, from: string, target: string): boolean {
  const pathOf = (address: string) => decode(new URL(address).pathname)
  const address = addressOf(name, from)
  return address
    ? normalize(pathOf(address)) === normalize(pathOf(target))
    : isNamed(name, pathOf(target))
}

function isNamed(name: string, path: string): boolean {
  const [wanted, whole] = [normalize(name.replace(/^\//, '')), normalize(path)]
  return wanted !== '' && (whole === wanted || whole.endsWith(`/${wanted}`))
}

/**
 * Finds the documents that names stand for. Of several with the same name, it is the one that is the
 * nearest to the top, and then the first one. Every address comes from `documents`.
 */
export function findNamed(
  names: string[],
  /** Addresses of all documents in the folder at the top. */
  documents: string[],
  top: string,
  /** The document with the links. */
  from: string,
): [name: string, href: string][] {
  const depth = (href: string) => href.split('/').length
  const sorted = documents.toSorted((a, b) => depth(a) - depth(b) || (a < b ? -1 : 1))
  const byName = Map.groupBy(
    sorted.map((href) => ({ href, path: decode(href.slice(top.length)) })),
    ({ path }) => lastOf(normalize(path)),
  )
  return names.flatMap((name) => {
    const address = addressOf(name, from)
    if (address && !address.startsWith(top)) return []
    const path = address ? decode(address.slice(top.length)) : name
    const all = byName.get(lastOf(normalize(path)))
    const match = all?.find((document) =>
      address ? normalize(path) === normalize(document.path) : isNamed(path, document.path),
    )
    return match ? [[name, match.href]] : []
  })
}

const lastOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

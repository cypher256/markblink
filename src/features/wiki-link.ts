import { readWikiLink, WIKI, type WikiLink } from '../folder/wiki'
import { request } from '../messages'
import { wikiLink as syntax } from '../render/syntax/wiki-link'
import { Slugger } from '../view/slug'
import { type Feature, findAll } from './feature'

interface Written extends WikiLink {
  element: HTMLElement
}

const LINKS = 'span.wiki-link'
const WHOLE = new RegExp(`^${WIKI}$`)

/** Each name is looked up once for a page. */
const asked = new Map<string, Promise<string | undefined>>()
/** They lead to headings that may be in a part of the document that is not on the page yet. */
let waiting: Written[] = []

/**
 * `[[name]]`, as in Obsidian. It becomes a link when there is a document with this name in the
 * project, and otherwise stays as it is written.
 */
export const wikiLink: Feature = {
  name: 'wiki-link',
  sign: /\[\[/,
  syntax,
  async enhance(blocks) {
    const links = [...waiting, ...findAll(blocks, LINKS).flatMap(read)]
    waiting = []
    if (links.length === 0) return
    if (location.protocol === 'file:') ask()
    await Promise.all(
      links.map(async (link) => {
        const { element, name, heading, shown } = link
        const address = name ? await asked.get(name) : ''
        // The place of a block cannot be found, but its document can.
        const id = heading && !heading.startsWith('^') ? new Slugger().slug(heading) : ''
        if (address === undefined || !element.isConnected) return
        if (!name && !(id && document.getElementById(id))) return void waiting.push(link)
        const leading = document.createElement('a')
        leading.href = address + (id && `#${encodeURIComponent(id)}`)
        leading.textContent = shown
        element.replaceWith(leading)
      }),
    )
  },
}

function read(element: HTMLElement): Written[] {
  const match = WHOLE.exec(element.textContent)
  return match ? [{ element, ...readWikiLink(match[1]!, match[2]) }] : []
}

/** Asks for all names on the page at once, because looking for them takes reading all folders. */
function ask(): void {
  const written = [...document.querySelectorAll<HTMLElement>(LINKS)].flatMap(read)
  const names = [...new Set(written.map(({ name }) => name))].filter(
    (name) => name && !asked.has(name),
  )
  if (names.length === 0) return
  const found = request('named', { names }).then((all) => new Map(all))
  for (const name of names)
    asked.set(
      name,
      found.then((all) => all.get(name)),
    )
}

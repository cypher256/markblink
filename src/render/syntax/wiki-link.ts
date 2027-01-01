import type { MarkdownIt } from 'markdown-it'
import { WIKI } from '../../folder/wiki'

const LINK = new RegExp(WIKI, 'y')

/**
 * Finds `[[name]]`. It stays as it is written, because nobody knows yet whether there is such a
 * document.
 */
export function wikiLink(md: MarkdownIt): void {
  md.inline.ruler.before('link', 'wiki-link', (state, silent) => {
    // A link cannot be inside another one. `silent` is for a text that may become one.
    if (silent || state.linkLevel > 0) return false
    LINK.lastIndex = state.pos
    const match = LINK.exec(state.src)
    if (!match) return false
    // `[name]: address` somewhere in the document gives the inner brackets a meaning.
    if (md.utils.normalizeReference(match[1]!) in (state.env.references ?? {})) return false
    state.push('wiki_link', '', 0).content = match[0]
    state.pos += match[0].length
    return true
  })
  md.renderer.rules.wiki_link = (tokens, i) =>
    `<span class="wiki-link">${md.utils.escapeHtml(tokens[i]!.content)}</span>`
}

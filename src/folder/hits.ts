import type { Goal } from '../view/goal'
import type { Found } from './search'

/** A press with one of these opens another tab or window. */
export const isForAnotherTab = (event: MouseEvent) =>
  event.ctrlKey || event.metaKey || event.shiftKey || event.altKey

/** The lines that were found in a document. */
export function buildHits(
  { href, hits, more }: Found,
  words: string[],
  lead: (link: HTMLAnchorElement, goal: Goal) => void,
): HTMLElement {
  const box = document.createElement('div')
  box.className = 'hits'
  for (const { line, text, marks, words: own = words } of hits) {
    const link = document.createElement('a')
    link.href = href
    link.title = text
    link.dir = 'auto'
    let end = 0
    for (const [from, to] of marks) {
      const mark = document.createElement('mark')
      mark.textContent = text.slice(from, to)
      link.append(text.slice(end, from), mark)
      end = to
    }
    link.append(text.slice(end))
    lead(link, { href, words: own, line })
    box.append(link)
  }
  if (more > 0) {
    const rest = document.createElement('p')
    rest.textContent = chrome.i18n.getMessage('treeMore', String(more))
    box.append(rest)
  }
  return box
}

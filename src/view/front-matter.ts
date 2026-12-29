import type { FrontMatter } from '../render/frontmatter'

/** Shows the settings of a document, folded so that reading starts at the text. */
export function buildFrontMatter({ source }: FrontMatter): HTMLElement {
  const details = document.createElement('details')
  details.className = 'front-matter'
  const summary = document.createElement('summary')
  summary.textContent = chrome.i18n.getMessage('frontMatter')
  const pre = document.createElement('pre')
  pre.textContent = source
  details.append(summary, pre)
  return details
}

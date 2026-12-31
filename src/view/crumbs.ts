import { pathOf, type Step, stepsTo } from './location'

/** More folders than this are left out at the start. */
const FOLDERS = 4

/**
 * Where a local document or folder is. The folders are links only on the page of a folder: beside a
 * document, the tree is the way to other folders.
 */
export function buildCrumbs(address: string, hasLinks = false): HTMLElement {
  const steps = stepsTo(address)
  const last = steps.pop()!
  const hidden = steps.slice(0, -FOLDERS)
  const element = document.createElement(hasLinks ? 'nav' : 'div')
  element.className = 'crumbs ui'
  if (!hasLinks) element.role = 'group'
  element.setAttribute('aria-label', chrome.i18n.getMessage('crumbs'))
  element.title = pathOf(address)
  const folders = steps.slice(-FOLDERS)
  if (hidden.length > 0) folders.unshift({ name: '…', url: hidden.at(-1)!.url })
  const current = buildItem(last)
  current.ariaCurrent = 'page'
  const list = document.createElement('ol')
  list.append(...folders.map((step) => buildItem(step, hasLinks)), current)
  element.append(list)
  return element
}

function buildItem({ name, url }: Step, isLink = false): HTMLElement {
  const item = document.createElement('li')
  const text = isLink ? Object.assign(document.createElement('a'), { href: url }) : item
  text.textContent = name
  text.dir = 'auto'
  if (isLink) item.append(text)
  return item
}

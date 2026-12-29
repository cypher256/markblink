import { pathOf, type Step, stepsTo } from './location'

/** More folders than this are left out at the start. */
const FOLDERS = 4

/** Where a local document or folder is, with a link to each folder on the way. */
export function buildCrumbs(address: string): HTMLElement {
  const steps = stepsTo(address)
  const last = steps.pop()!
  const hidden = steps.slice(0, -FOLDERS)
  const element = document.createElement('nav')
  element.className = 'crumbs ui'
  element.setAttribute('aria-label', chrome.i18n.getMessage('crumbs'))
  element.title = pathOf(address)
  const list = document.createElement('ol')
  if (hidden.length > 0) list.append(buildLink({ name: '…', url: hidden.at(-1)!.url }))
  list.append(...steps.slice(-FOLDERS).map(buildLink))
  const current = document.createElement('li')
  current.textContent = last.name
  current.dir = 'auto'
  current.ariaCurrent = 'page'
  list.append(current)
  element.append(list)
  return element
}

function buildLink({ name, url }: Step): HTMLElement {
  const link = document.createElement('a')
  link.href = url
  link.textContent = name
  link.dir = 'auto'
  const item = document.createElement('li')
  item.append(link)
  return item
}

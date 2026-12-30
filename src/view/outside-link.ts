import { isSandboxed } from './location'

/** A link to a page about this extension. */
export function buildOutsideLink(href: string, text: string): HTMLAnchorElement {
  const link = document.createElement('a')
  link.href = href
  link.textContent = text
  // The page must not learn which document is open.
  link.rel = 'noreferrer'
  // A sandboxed page may not open tabs.
  if (!isSandboxed()) link.target = '_blank'
  return link
}

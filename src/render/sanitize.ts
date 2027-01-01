import DOMPurify from 'dompurify'

const FORBIDDEN_TAGS = ['style', 'form', 'button', 'select', 'textarea']

/**
 * What a document may set with `style` attributes. Nothing here can load a file or take text out
 * of its place on the page.
 */
const ALLOWED_STYLES = new Set([
  'background-color',
  'color',
  'font-style',
  'font-weight',
  'height',
  'max-width',
  'text-align',
  'text-decoration-line',
  'vertical-align',
  'width',
])

/**
 * The same for a drawing that a library has made of a text in the document. Nothing in it may load a
 * file or color the page around it.
 */
export const sanitizeDrawing = (svg: string): string =>
  DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true },
    FORBID_TAGS: ['image', 'style'],
    FORBID_ATTR: ['style'],
  })

/**
 * Removes scripts and anything else that could act on its own from a document's HTML.
 *
 * Do not use DOMPurify's own nodes (`RETURN_DOM_FRAGMENT`) here. In a content script, removing an
 * attribute such as `onerror` does not remove the handler that Chrome already made from it, and
 * the handler still runs once the node is shown. Nodes built again from the clean text never had
 * one.
 */
export function sanitize(html: string): DocumentFragment {
  const template = document.createElement('template')
  template.innerHTML = DOMPurify.sanitize(html, { FORBID_TAGS: FORBIDDEN_TAGS })
  const { content } = template

  // The check boxes of task lists are the only inputs a document needs.
  for (const input of content.querySelectorAll('input')) {
    if (input.type === 'checkbox') input.disabled = true
    else input.remove()
  }
  for (const { style } of content.querySelectorAll<HTMLElement>('[style]')) {
    for (const name of [...style]) if (!ALLOWED_STYLES.has(name)) style.removeProperty(name)
  }
  return content
}

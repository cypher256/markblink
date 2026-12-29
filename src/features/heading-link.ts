import { describe, icon } from '../view/button'
import { type Feature, findAll } from './feature'

/** A link next to each heading, to open or share exactly that place. */
export const headingLink: Feature = {
  name: 'heading-link',
  enhance(blocks) {
    for (const heading of findAll(blocks, 'h1, h2, h3, h4, h5, h6')) {
      if (!heading.id) continue
      const link = document.createElement('a')
      link.className = 'heading-link ui'
      link.href = `#${encodeURIComponent(heading.id)}`
      describe(link, chrome.i18n.getMessage('headingLink', heading.textContent.trim()))
      link.append(icon('link'))
      heading.append(link)
    }
  },
}

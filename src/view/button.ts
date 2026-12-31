const ICONS = {
  check: 'M5 12.5l5 5L19.5 7',
  close: 'M6 6l12 12M18 6L6 18',
  compare: 'M4 5h16v14H4zM12 5v14M6.5 10h3M14.5 10h3M14.5 14h3',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  inline: 'M4 5h16v14H4zM4 12h16M7 8.5h7M7 15.5h10',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  minus: 'M5 12h14',
  look: 'M10.3 5.1L10.5 2.6L13.5 2.6L13.7 5.1L15.7 5.9L17.6 4.3L19.7 6.4L18.1 8.3L18.9 10.3L21.4 10.5L21.4 13.5L18.9 13.7L18.1 15.7L19.7 17.6L17.6 19.7L15.7 18.1L13.7 18.9L13.5 21.4L10.5 21.4L10.3 18.9L8.3 18.1L6.4 19.7L4.3 17.6L5.9 15.7L5.1 13.7L2.6 13.5L2.6 10.5L5.1 10.3L5.9 8.3L4.3 6.4L6.4 4.3L8.3 5.9zM15 12a3 3 0 1 1-6 0a3 3 0 0 1 6 0z',
  next: 'M12 5v14M6 13l6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  previous: 'M12 19V5M6 11l6-6 6 6',
  reset: 'M4 5v5h5M4.6 10a8 8 0 1 1-.4 4.5',
  save: 'M12 4v11M7 10l5 5 5-5M4 20h16',
  sidebar: 'M4 5h16v14H4zM10 5v14',
  read: 'M5 6h14M5 10h14M5 14h14M5 18h9',
  source: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
} as const

export type Icon = keyof typeof ICONS

export function icon(name: Icon): SVGSVGElement {
  const SVG = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.classList.add('icon')
  const path = document.createElementNS(SVG, 'path')
  path.setAttribute('d', ICONS[name])
  svg.append(path)
  return svg
}

/** A button with a picture. Its text is read aloud and shown when pointed at. */
export function button(name: Icon, label: string, action: () => unknown): HTMLButtonElement {
  const element = document.createElement('button')
  element.type = 'button'
  element.className = `icon-button ui ${name}-button`
  describe(element, chrome.i18n.getMessage(label))
  element.append(icon(name))
  element.addEventListener('click', action)
  return element
}

export function describe(element: HTMLElement, text: string): void {
  element.title = text
  element.setAttribute('aria-label', text)
}

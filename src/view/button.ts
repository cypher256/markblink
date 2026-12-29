const ICONS = {
  close: 'M6 6l12 12M18 6L6 18',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  minus: 'M5 12h14',
  look: 'M3 18l5-12 5 12M5 14h6M15 18l3-7 3 7M16 16h4',
  plus: 'M12 5v14M5 12h14',
  save: 'M12 4v11M7 10l5 5 5-5M4 20h16',
  sidebar: 'M4 5h16v14H4zM10 5v14',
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

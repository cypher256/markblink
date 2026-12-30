import { DEFAULTS, LIMITS } from '../../settings'

const { min, max } = LIMITS.sidebarWidth
const { style } = document.documentElement

/** The edge of the sidebar, which can be dragged, or moved with the arrow keys. */
export function createGrip(width: number, changed: (width: number) => void) {
  const element = document.createElement('div')
  const label = chrome.i18n.getMessage('sidebarWidth')
  element.className = 'sidebar-grip'
  element.tabIndex = 0
  element.title = label
  element.setAttribute('role', 'separator')
  element.setAttribute('aria-orientation', 'vertical')
  element.setAttribute('aria-label', label)
  element.setAttribute('aria-valuemin', String(min))
  element.setAttribute('aria-valuemax', String(max))
  const isRtl = () => getComputedStyle(element).direction === 'rtl'

  const set = (value: number) => {
    width = Math.round(Math.min(max, Math.max(min, value)))
    element.setAttribute('aria-valuenow', String(width))
    style.setProperty('--sidebar-width', `${width}px`)
  }
  element.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    event.preventDefault()
    element.focus()
    element.setPointerCapture(event.pointerId)
  })
  element.addEventListener('pointermove', ({ pointerId, clientX }) => {
    if (element.hasPointerCapture(pointerId)) set(isRtl() ? innerWidth - clientX : clientX)
  })
  element.addEventListener('lostpointercapture', () => changed(width))
  element.addEventListener('dblclick', () => {
    set(DEFAULTS.sidebarWidth)
    changed(width)
  })
  element.addEventListener('keydown', ({ key }) => {
    const step = { ArrowLeft: -16, ArrowRight: 16 }[key]
    if (!step) return
    set(width + (isRtl() ? -step : step))
    changed(width)
  })
  set(width)
  /** Shows a width that was chosen elsewhere, but not while the reader is dragging the edge. */
  const follow = (value: number) => {
    if (!element.matches(':active')) set(value)
  }
  return { element, follow }
}

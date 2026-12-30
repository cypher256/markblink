import { button } from '../view/button'
import { type Feature, findAll } from './feature'

/** Smaller pictures are badges and icons, not something to look at closely. */
const MIN_WIDTH = 160

/** Opens pictures in the whole window, to look at them closely. */
export const zoom: Feature = {
  name: 'zoom',
  enhance(blocks) {
    for (const image of findAll<HTMLImageElement>(blocks, 'img')) {
      if (image.closest('a, button')) continue
      if (image.complete && image.naturalWidth > 0) addImage(image)
      // One that is missing may come later.
      else image.addEventListener('load', () => addImage(image), { once: true })
    }
  },
}

function addImage(image: HTMLImageElement): void {
  if (image.naturalWidth < MIN_WIDTH || !image.isConnected) return
  const opener = document.createElement('button')
  opener.type = 'button'
  opener.className = 'image-button'
  // A picture has one image for each theme, and chooses only among its own children.
  const picture = image.closest('picture') ?? image
  picture.replaceWith(opener)
  opener.append(picture)
  opener.addEventListener('click', () => {
    const large = image.cloneNode() as HTMLImageElement
    large.src = image.currentSrc
    large.removeAttribute('width')
    large.removeAttribute('height')
    large.removeAttribute('style')
    openZoom([large])
  })
}

/** Shows copies of the elements in the whole window. */
export function openZoom(elements: Element[]): void {
  const dialog = document.createElement('dialog')
  dialog.className = 'zoom ui'
  dialog.setAttribute('aria-label', chrome.i18n.getMessage('zoomed'))
  const stage = document.createElement('div')
  stage.className = 'zoom-stage'
  stage.append(...elements.map((element) => element.cloneNode(true)))

  let scale = 1
  let x = 0
  let y = 0
  const move = () => (stage.style.transform = `translate(${x}px, ${y}px) scale(${scale})`)
  /** Changes the size and keeps the given point, measured from the middle, where it is. */
  const resize = (factor: number, pointX = 0, pointY = 0) => {
    const next = Math.min(Math.max(scale * factor, 0.2), 20)
    x = pointX - ((pointX - x) * next) / scale
    y = pointY - ((pointY - y) * next) / scale
    scale = next
    move()
  }

  dialog.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
      const fromMiddle = [event.clientX - innerWidth / 2, event.clientY - innerHeight / 2] as const
      resize(Math.exp(-event.deltaY / (event.ctrlKey ? 100 : 400)), ...fromMiddle)
    },
    { passive: false },
  )
  dialog.addEventListener('pointerdown', (event) => {
    if (event.target instanceof Element && event.target.closest('button')) return
    event.preventDefault()
    dialog.setPointerCapture(event.pointerId)
  })
  dialog.addEventListener('pointermove', (event) => {
    if (!dialog.hasPointerCapture(event.pointerId)) return
    x += event.movementX
    y += event.movementY
    move()
  })
  dialog.addEventListener('keydown', (event) => {
    const step = 60
    const keys: Record<string, () => void> = {
      '+': () => resize(1.25),
      '=': () => resize(1.25),
      '-': () => resize(0.8),
      '0': () => {
        ;[scale, x, y] = [1, 0, 0]
        move()
      },
      ArrowLeft: () => ((x += step), move()),
      ArrowRight: () => ((x -= step), move()),
      ArrowUp: () => ((y += step), move()),
      ArrowDown: () => ((y -= step), move()),
    }
    const action = event.ctrlKey || event.metaKey || event.altKey ? undefined : keys[event.key]
    if (!action) return
    event.preventDefault()
    action()
  })
  dialog.addEventListener('close', () => dialog.remove())

  const controls = document.createElement('div')
  controls.className = 'zoom-controls'
  controls.append(
    button('minus', 'zoomOut', () => resize(0.8)),
    button('plus', 'zoomIn', () => resize(1.25)),
    button('close', 'close', () => dialog.close()),
  )
  dialog.append(stage, controls)
  document.body.append(dialog)
  dialog.showModal()
}

import { blocksFrom } from './blocks'
import { decode } from './decode'

interface Place {
  /** Which block of the document was at the top of the window. */
  block: number
  /** How far its top was from the top of the window. */
  offset: number
}

/**
 * Chrome looks for the place to return to, or for the heading in the address, before the document
 * is there. So find it again once it is.
 */
export async function goToPlace(article: HTMLElement): Promise<void> {
  const [navigation] = performance.getEntriesByType('navigation')
  const isBack = (navigation as PerformanceNavigationTiming).type !== 'navigate'
  if (isBack && (await returnToPlace(article))) return
  const id = decode(location.hash.slice(1))
  const target = id && document.getElementById(id)
  // Below the header, which is there again on the way up.
  if (target) await scrollUntilThere(target, 64)
}

/** Goes to the place that this entry of the history remembers, if it does. */
export async function returnToPlace(article: HTMLElement): Promise<boolean> {
  const place = (history.state as { markblinkPlace?: Place } | null)?.markblinkPlace
  if (!place) return false
  const block = blocksOf(article)[place.block]
  if (block) await scrollUntilThere(block, place.offset)
  return true
}

const blocksOf = (article: HTMLElement): Element[] =>
  [...article.children].flatMap((part) => [...part.children])

export const hasPlace = () =>
  location.hash !== '' ||
  (history.state as { markblinkPlace?: Place } | null)?.markblinkPlace !== undefined

/** Remembers the place in this entry of the history, for the back button and for reloading. */
export function rememberPlace(article: HTMLElement): void {
  const remember = () => {
    if (article.hidden) return
    const { value: first } = blocksFrom(article, 0).next()
    const block = first ? blocksOf(article).indexOf(first) : -1
    const offset = first?.getBoundingClientRect().top ?? 0
    const markblinkPlace: Place | undefined = scrollY > 0 ? { block, offset } : undefined
    history.replaceState({ ...(history.state as object | null), markblinkPlace }, '')
  }
  addEventListener('pagehide', remember)
  // When a page is loaded again, what it writes while it is left comes too late.
  addEventListener('scrollend', remember)
}

/** Blocks get their real height only when they come near, which moves the ones after them. */
export async function scrollUntilThere(
  element: Pick<Element, 'getBoundingClientRect'>,
  offset: number,
): Promise<void> {
  for (let i = 0; i < 20; i++) {
    const distance = element.getBoundingClientRect().top - offset
    if (i > 1 && Math.abs(distance) < 2) return
    const before = scrollY
    scrollBy({ top: distance, behavior: 'instant' })
    await new Promise((resolve) => requestAnimationFrame(resolve))
    // The end of the document does not reach the top of the window.
    if (i > 1 && scrollY === before) return
  }
}

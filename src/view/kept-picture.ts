import { codeOf } from '../layout'
import { request, type Version } from '../messages'
import { filesIn, renew } from './picture-files'

export type Codes = Version['pictures']

/**
 * Lets the pictures in a part of an old version show what the reader knows, and those of the
 * version on the page what is there now. The part must not be on the page yet.
 */
export function choosePictures(part: ParentNode, codes: Codes, now: Codes): void {
  for (const image of part.querySelectorAll('img')) {
    const picture = image.closest('picture')
    const sources = [...(picture?.querySelectorAll('source') ?? [])]
    // Only what fits the window and the theme was on the page.
    const shown = [...sources.filter(({ media }) => matchMedia(media).matches), image]
    const file = shown.flatMap(filesOf).find((file) => codes[codeOf(file)] !== undefined)
    if (!file) continue
    const code = codes[codeOf(file)]!
    if (code && code === now[codeOf(file)]) {
      renew(image, file, `?${code}`)
      continue
    }
    for (const source of sources) source.remove()
    for (const name of ['src', 'srcset']) image.removeAttribute(name)
    void showKept(image, code)
  }
}

/** The files that a single `img` or `source` names. */
function filesOf(one: Element): string[] {
  const alone = document.createElement('template').content
  alone.append(one.cloneNode())
  return filesIn(alone)
}

/** Puts a picture that was kept into an element that shows nothing yet. */
export async function showKept(image: HTMLImageElement, code: string): Promise<void> {
  const kept = code ? await request('recallPicture', { code }) : null
  if (!kept) {
    const lost = document.createElement('span')
    lost.className = 'picture-lost'
    lost.textContent = chrome.i18n.getMessage(code ? 'pictureLost' : 'pictureNone')
    image.replaceWith(lost)
    return
  }
  image.src = kept.address
  // The copy may be smaller, but takes the room of the picture itself.
  if (kept.width && !image.hasAttribute('width') && !image.style.width) image.width = kept.width
}

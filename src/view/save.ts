import { request } from '../messages'
import { loadedParts } from '../parts'
import { LINE } from '../render/syntax/lines'
import { readCss } from '../settings'
import { GONE, MARK } from './changes'
import { download } from './download'
import { isSandboxed } from './location'

/**
 * Saves the document as one HTML file that needs neither the extension nor other files. Answers
 * whether it worked.
 */
export async function savePage(article: HTMLElement): Promise<boolean> {
  const copy = article.cloneNode(true) as HTMLElement
  // A copy that is not on the page does not know which of its files a picture shows.
  const shown = [...article.querySelectorAll('img')].map(({ currentSrc, src }) => currentSrc || src)
  const images = [...copy.querySelectorAll('img')]
  delete copy.dataset.title
  // It is behind its source, or behind an old version.
  copy.hidden = false
  for (const element of copy.querySelectorAll('.ui')) element.remove()
  for (const name of [MARK, GONE, LINE])
    for (const element of copy.querySelectorAll(`[${name}]`)) element.removeAttribute(name)
  for (const opener of copy.querySelectorAll('.image-button'))
    opener.replaceWith(...opener.childNodes)
  await Promise.all(images.map((image, i) => keepPicture(image, shown[i]!)))

  const page = document.implementation.createHTMLDocument(document.title)
  const { lang } = document.documentElement
  if (lang) page.documentElement.lang = lang
  const charset = page.createElement('meta')
  charset.setAttribute('charset', 'utf-8')
  const viewport = page.createElement('meta')
  viewport.name = 'viewport'
  viewport.content = 'width=device-width'
  const style = page.createElement('style')
  style.textContent = await request('styles', { parts: loadedParts() })
  const own = page.createElement('style')
  own.textContent = await readCss()
  page.head.prepend(charset, viewport)
  page.head.append(style)
  if (own.textContent) page.head.append(own)
  page.body.append(page.adoptNode(copy))

  const html = `<!doctype html>\n${page.documentElement.outerHTML}\n`
  const name = `${document.title.replace(/[\\/:*?"<>|\p{Cc}\s]+/gu, ' ').trim() || 'document'}.html`
  // A sandboxed page, such as a raw file on GitHub, may not save files.
  // The extension has room for 10 MB on the way.
  if (isSandboxed()) return (await request('save', { name, html })) !== null
  download(name, html)
  return true
}

/** Puts a local picture into the file, and gives one from the web its full address. */
async function keepPicture(image: HTMLImageElement, url: string): Promise<void> {
  image.removeAttribute('srcset')
  if (!url) return
  const data = url.startsWith('file:') ? await request('picture', { url }) : null
  // Without the picture, keep what the document says rather than the reader's own folders.
  if (data) {
    image.src = data
    // The others may be local files, which are not there for somebody else.
    for (const source of image.closest('picture')?.querySelectorAll('source') ?? []) source.remove()
  } else if (!url.startsWith('file:')) image.src = url
}

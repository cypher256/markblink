const withoutQuery = (address: string) => address.split(/[?#]/, 1)[0]!

/** The address of a local file, or nothing. */
function localFile(address: string): string | undefined {
  if (!URL.canParse(address, document.baseURI)) return
  const { protocol, href } = new URL(address, document.baseURI)
  return protocol === 'file:' ? withoutQuery(href) : undefined
}

/** The local file that a picture shows, or tries to show. */
export const fileOf = ({ currentSrc, src }: HTMLImageElement): string | undefined =>
  localFile(currentSrc || src)

/** The addresses in a `srcset` may have a size behind them. */
const ADDRESSES = /(?<=^|,)\s*[^\s,]+/g

/** All local files that the pictures in a part of a document name. */
export const filesIn = (root: ParentNode): string[] =>
  [...root.querySelectorAll('img, source')]
    .flatMap((one) => [
      ...(one.getAttribute('srcset')?.match(ADDRESSES) ?? []),
      one.getAttribute('src') ?? '',
    ])
    .flatMap((address) => (address.trim() && localFile(address.trim())) || [])

/** Chrome would show again what it has already read, so the file gets another address. */
export function renew(picture: HTMLImageElement, file: string, query: string): void {
  /** Changes the address of this file, and leaves all others as they are. */
  const change = (address: string) =>
    localFile(address) === file ? withoutQuery(address) + query : address
  const sources = picture.closest('picture')?.querySelectorAll('source') ?? []
  for (const one of [picture, ...sources]) {
    const list = one.getAttribute('srcset')
    if (list)
      one.setAttribute(
        'srcset',
        list.replace(ADDRESSES, (part) => change(part.trim())),
      )
  }
  const address = picture.getAttribute('src')
  if (address) picture.setAttribute('src', change(address))
}

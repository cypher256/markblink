export const MARKDOWN_EXTENSION = /\.(?:md|markdown|mdown|mkdn?|mdx)$/i
const PLAIN_TEXT = /^text\/(?:plain|markdown|x-markdown)$/i
const MARKDOWN_TYPE = /^text\/(?:x-)?markdown$/i

export interface PageInfo {
  url: string
  contentType: string
}

/** Decides whether a page the browser shows as plain text is a Markdown document. */
export function isMarkdownPage({ url, contentType }: PageInfo): boolean {
  if (!PLAIN_TEXT.test(contentType)) return false
  const { protocol, pathname } = new URL(url)
  if (protocol !== 'file:' && MARKDOWN_TYPE.test(contentType)) return true
  return MARKDOWN_EXTENSION.test(pathname)
}

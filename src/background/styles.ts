import type { PartName } from '../parts'
import { toDataUrl } from '../source/file'

const FONT = /url\(["']?chrome-extension:\/\/[^/]+\/(fonts\/[^"')]+)["']?\)/g

/** Joins style sheets of the extension and puts the fonts they use inside. */
export async function readStyles(parts: PartName[]): Promise<string> {
  const files = ['viewer.css', ...(parts.includes('math') ? ['math.css'] : [])]
  const css = (await Promise.all(files.map((file) => readText(file)))).join('\n')
  const fonts = new Map<string, string>()
  for (const [, file] of css.matchAll(FONT)) {
    if (!fonts.has(file!)) fonts.set(file!, await readFont(file!))
  }
  return css.replace(FONT, (_match, file: string) => `url(${fonts.get(file)})`)
}

const open = (file: string) => fetch(chrome.runtime.getURL(file))
const readText = async (file: string) => (await open(file)).text()
const readFont = async (file: string) =>
  toDataUrl(await (await open(file)).arrayBuffer(), 'font/woff2')

import type { Mermaid } from '@mermaid-js/mermaid-base'
import { providePart } from '../../parts'

/** Hands over the library, which comes in two sizes. */
export function provideMermaid(
  name: 'mermaid' | 'mermaid-common',
  mermaid: Mermaid,
  ready?: Promise<unknown>,
): void {
  let count = 0
  let prepared: 'light' | 'dark' | undefined
  providePart(name, async (source, theme) => {
    await ready
    if (theme !== prepared) prepare(mermaid, theme)
    prepared = theme
    const { svg } = await mermaid.render(`markblink-${name}-${count++}`, source)
    return svg
  })
}

function prepare(mermaid: Mermaid, theme: 'light' | 'dark'): void {
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    // A document must not change these, or it could load files from the web with a style sheet.
    secure: [
      'secure',
      'securityLevel',
      'startOnLoad',
      'maxTextSize',
      'suppressErrorRendering',
      'maxEdges',
      'themeCSS',
      'fontFamily',
      'altFontFamily',
    ],
    theme: theme === 'dark' ? 'dark' : 'default',
    fontFamily: 'system-ui, sans-serif',
  })
}

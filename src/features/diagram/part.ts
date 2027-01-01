import mermaid from 'mermaid'
import { providePart } from '../../parts'

let count = 0
let prepared: 'light' | 'dark' | undefined

providePart('diagram', async (source, theme) => {
  if (theme !== prepared) prepare(theme)
  prepared = theme
  const { svg } = await mermaid.render(`markblink-diagram-${count++}`, source)
  return svg
})

function prepare(theme: 'light' | 'dark'): void {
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

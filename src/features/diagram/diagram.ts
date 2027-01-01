import { loadPart } from '../../parts'
import { button } from '../../view/button'
import { type Feature, findAll } from '../feature'
import { openZoom } from '../zoom'

/**
 * Mermaid diagrams. Each one is drawn for both themes, and the style sheet shows the right one, so
 * that changing the theme, printing, and saved files need no drawing. The theme that the reader
 * sees comes first, for all diagrams.
 */
export const diagram: Feature = {
  name: 'diagram',
  async enhance(blocks) {
    const sources = findAll(blocks, '.code-frame > pre > code.language-mermaid')
    if (sources.length === 0) return
    const draw = await loadPart('diagram')
    if (!draw) return
    const theme = isDark() ? 'dark' : 'light'
    const later: (() => Promise<void>)[] = []
    for (const source of sources) {
      const frame = source.closest('.code-frame')!
      const text = source.textContent
      const drawings = { light: buildDrawing('light'), dark: buildDrawing('dark') }
      try {
        drawings[theme].innerHTML = await draw(text, theme)
        const figure = document.createElement('figure')
        figure.className = 'diagram'
        figure.append(drawings.light, drawings.dark)
        frame.replaceChildren(figure)
        addZoom(figure)
        const other = theme === 'dark' ? 'light' : 'dark'
        later.push(async () => {
          drawings[other].innerHTML = await draw(text, other)
        })
      } catch (error) {
        const message = document.createElement('p')
        message.className = 'diagram-error'
        message.textContent = `${chrome.i18n.getMessage('diagramError')} ${firstLine(error)}`
        frame.prepend(message)
      }
    }
    for (const drawOther of later) {
      await drawOther().catch((error) => console.error('Markblink: diagram', error))
    }
  },
}

function isDark(): boolean {
  const { colorScheme } = getComputedStyle(document.documentElement)
  return (
    colorScheme === 'dark' ||
    (colorScheme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
  )
}

function buildDrawing(theme: 'light' | 'dark'): HTMLElement {
  const drawing = document.createElement('div')
  drawing.className = `diagram-${theme}`
  return drawing
}

const firstLine = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).split('\n', 1)[0]

function addZoom(figure: HTMLElement): void {
  const drawings = [...figure.children]
  figure.append(button('plus', 'zoomDiagram', () => openZoom(drawings)))
}

import { loadPart } from '../../parts'
import { button } from '../../view/button'
import { type Feature, findAll } from '../feature'
import { openZoom } from '../zoom'

/**
 * Mermaid diagrams. Each one is drawn for both themes, and the style sheet shows the right one, so
 * that changing the theme, printing, and saved files need no drawing.
 */
export const diagram: Feature = {
  name: 'diagram',
  async enhance(blocks) {
    const sources = findAll(blocks, '.code-frame > pre > code.language-mermaid')
    if (sources.length === 0) return
    const draw = await loadPart('diagram')
    if (!draw) return
    for (const source of sources) {
      const frame = source.closest('.code-frame')!
      try {
        const figure = document.createElement('figure')
        figure.className = 'diagram'
        for (const theme of ['light', 'dark'] as const) {
          const drawing = document.createElement('div')
          drawing.className = `diagram-${theme}`
          drawing.innerHTML = await draw(source.textContent, theme)
          figure.append(drawing)
        }
        frame.replaceChildren(figure)
        addZoom(figure)
      } catch (error) {
        const message = document.createElement('p')
        message.className = 'diagram-error'
        message.textContent = `${chrome.i18n.getMessage('diagramError')} ${firstLine(error)}`
        frame.prepend(message)
      }
    }
  },
}

const firstLine = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).split('\n', 1)[0]

function addZoom(figure: HTMLElement): void {
  const drawings = [...figure.children]
  figure.append(button('plus', 'zoomDiagram', () => openZoom(drawings)))
}

import { loadPart } from '../../parts'
import { sanitizeDrawing } from '../../render/sanitize'
import { button } from '../../view/button'
import { type Feature, findAll } from '../feature'
import { openZoom } from '../zoom'
import { Drawer } from './drawer'

type Draw = (source: string, theme: 'light' | 'dark') => Promise<string | undefined>

const LANGUAGES: Record<string, () => Draw | Promise<Draw | undefined>> = {
  mermaid: () => drawMermaid,
  plantuml: () => drawPlantUml,
  puml: () => drawPlantUml,
  uml: () => drawPlantUml,
  dot: () => drawGraphviz,
  graphviz: () => drawGraphviz,
}
const SOURCES = Object.keys(LANGUAGES)
  .map((name) => `.code-frame > pre > code.language-${name}`)
  .join()

/**
 * Diagrams. Each one is drawn for both themes, and the style sheet shows the right one, so
 * that changing the theme, printing, and saved files need no drawing. The theme that the reader
 * sees comes first, for all diagrams.
 */
export const diagram: Feature = {
  name: 'diagram',
  async enhance(blocks) {
    const sources = findAll(blocks, SOURCES)
    if (sources.length === 0) return
    const theme = isDark() ? 'dark' : 'light'
    const later: (() => Promise<void>)[] = []
    for (const source of sources) {
      const frame = source.closest('.code-frame')!
      const text = source.textContent
      const draw = await LANGUAGES[/\blanguage-(\w+)/.exec(source.className)![1]!]!()
      if (!draw) continue
      const drawings = { light: buildDrawing('light'), dark: buildDrawing('dark') }
      try {
        const drawing = await draw(text, theme)
        if (drawing === undefined) continue
        drawings[theme].innerHTML = drawing
        const figure = document.createElement('figure')
        figure.className = 'diagram'
        figure.append(drawings.light, drawings.dark)
        frame.replaceChildren(figure)
        addZoom(figure)
        const other = theme === 'dark' ? 'light' : 'dark'
        later.push(async () => {
          try {
            drawings[other].innerHTML = (await draw(text, other)) ?? ''
          } catch (error) {
            drawings[other].append(buildMessage(error))
          }
        })
      } catch (error) {
        frame.prepend(buildMessage(error))
      }
    }
    for (const drawOther of later) await drawOther()
  },
}

/** The smaller part says when it does not know a kind of diagram. */
const drawMermaid: Draw = async (source, theme) => {
  const draw = await loadPart('mermaid-common')
  try {
    return await draw?.(source, theme)
  } catch (error) {
    if ((error as { code?: string }).code !== 'UNSUPPORTED_DIAGRAM') throw error
  }
  return (await loadPart('mermaid'))?.(source, theme)
}

const graphviz = new Drawer(['graphviz'])
const drawGraphviz: Draw = (source, theme) =>
  finish(theme, /color|filled/i.test(source), (isDark) => graphviz.draw({ source, isDark }))

const plantUml = new Drawer(['graphviz', 'plantuml'])
const PLANTUML_COLORS = /(?:\S +|\[)#\w|^#[\w:]+:.*;|skinparam|<style>|<color|<back|!theme/im
const drawPlantUml: Draw = (source, theme) =>
  finish(theme, PLANTUML_COLORS.test(source), async (isDark) => {
    const svg = await plantUml.draw({ source, isDark })
    const line = svg && WRONG.exec(svg)?.[1]
    if (!line) return svg?.replace(GROUND, '')
    const drawing = new DOMParser().parseFromString(svg, 'image/svg+xml')
    throw new Error(`${line}: ${[...drawing.querySelectorAll('text')].at(-1)!.textContent.trim()}`)
  })

/** PlantUML draws what is wrong, green on black. The last line says what it is. */
const WRONG = /\[From textarea \((line \d+)\) \]<\/text>/
/** In the dark, some of its diagrams have a ground that is not that of the page. */
const GROUND = /<rect [^>]*fill="#1B1B1B" stroke="none"\/>/

let drawn = 0

/**
 * Takes out what could act on its own. Colors that the writer has chosen are meant for white paper:
 * with other lines and letters around them, they could not be read.
 */
async function finish(
  theme: 'light' | 'dark',
  hasColors: boolean,
  draw: (isDark: boolean) => Promise<string | undefined>,
): Promise<string | undefined> {
  const needsPaper = theme === 'dark' && hasColors
  const svg = await draw(theme === 'dark' && !needsPaper)
  if (svg === undefined) return
  // Parts of a drawing name others, and the next drawing may use the same names.
  const id = `markblink-drawing-${drawn++}-`
  const safe = sanitizeDrawing(svg).replace(/<[^>]+>/g, (tag) =>
    tag.replace(/\b(id="|url\(#)/g, `$1${id}`),
  )
  return needsPaper ? safe.replace('<svg ', '<svg class="on-paper" ') : safe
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

function buildMessage(error: unknown): HTMLElement {
  const message = document.createElement('p')
  message.className = 'diagram-error'
  const [line] = (error instanceof Error ? error.message : String(error)).split('\n', 1)
  message.textContent = `${chrome.i18n.getMessage('diagramError')} ${line}`
  return message
}

function addZoom(figure: HTMLElement): void {
  const drawings = [...figure.children]
  figure.append(button('plus', 'zoomDiagram', () => openZoom(drawings)))
}

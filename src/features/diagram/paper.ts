/**
 * What PlantUML needs of a page, for a worker, which has none: it puts a drawing together from
 * elements, measures letters on a canvas, and then asks for the text of it all.
 */
const ESCAPED: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
const write = (text: string) => text.replace(/[&<>"]/g, (sign) => ESCAPED[sign]!)

class Element {
  readonly style = {}
  readonly ownerDocument = paper
  readonly #attributes = new Map<string, string>()
  #children: (Element | string)[] = []

  constructor(private readonly name: string) {}

  setAttribute(name: string, value: unknown): void {
    this.#attributes.set(name, String(value))
  }

  setAttributeNS(_space: string, name: string, value: unknown): void {
    this.setAttribute(name, value)
  }

  appendChild(child: Element): Element {
    this.#children.push(child)
    return child
  }

  get firstChild(): Element | string | undefined {
    return this.#children[0]
  }

  set textContent(text: string) {
    this.#children = text ? [text] : []
  }

  /** Only asked of a text, which then is its only child. */
  getBBox(): { width: number; height: number; x: number; y: number } {
    const context = new OffscreenCanvas(1, 1).getContext('2d')!
    context.font = `${this.#attributes.get('font-size')}px ${this.#attributes.get('font-family')}`
    const text = context.measureText(String(this.#children[0] ?? ''))
    const { width, fontBoundingBoxAscent: above, fontBoundingBoxDescent: below } = text
    return { width, height: above + below, x: 0, y: -above }
  }

  write(): string {
    const attributes = [...this.#attributes].map(([name, value]) => ` ${name}="${write(value)}"`)
    const inside = this.#children.map((child) =>
      typeof child === 'string' ? write(child) : child.write(),
    )
    return `<${this.name}${attributes.join('')}>${inside.join('')}</${this.name}>`
  }
}

const paper = {
  createElementNS: (_space: string, name: string) => new Element(name),
  createElement: (name: string) =>
    name === 'canvas' ? new OffscreenCanvas(1, 1) : new Element(name),
  // It is a note about the source, which nobody reads here.
  createProcessingInstruction: () => '',
  importNode: (node: Element) => node,
  getElementById: () => null,
  body: { appendChild: () => {}, removeChild: () => {} },
}

Object.assign(globalThis, {
  window: globalThis,
  document: paper,
  XMLSerializer: class {
    serializeToString = (node: Element) => node.write()
  },
})

export {}

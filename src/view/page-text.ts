/** The text of elements in one piece, and where each part of it is on the page. */
export class PageText {
  readonly text: string
  readonly #nodes: { node: Text; start: number }[] = []

  constructor(root: Element) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (node) =>
        node instanceof Text
          ? NodeFilter.FILTER_ACCEPT
          : (node as Element).matches('.ui, svg')
            ? NodeFilter.FILTER_REJECT
            : NodeFilter.FILTER_SKIP,
    })
    const parts: string[] = []
    let start = 0
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text) {
      this.#nodes.push({ node, start })
      parts.push(node.data)
      start += node.length
    }
    this.text = parts.join('')
  }

  range(start: number, end: number): Range {
    const range = document.createRange()
    range.setStart(...this.#at(start))
    // The end belongs to the last letter, and not to the node after it.
    const [node, offset] = this.#at(end - 1)
    range.setEnd(node, offset + 1)
    return range
  }

  #at(index: number): [Text, number] {
    const { node, start } = this.#nodes[lastBefore(this.#nodes, index)]!
    return [node, index - start]
  }
}

/** The last item that starts at the index or before it. */
export function lastBefore(items: { start: number }[], index: number): number {
  let low = 0
  let high = items.length
  while (high - low > 1) {
    const middle = (low + high) >> 1
    if (items[middle]!.start <= index) low = middle
    else high = middle
  }
  return low
}

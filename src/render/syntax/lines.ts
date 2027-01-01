import type { MarkdownIt } from 'markdown-it'

/** Says on which line of the source a part of a block starts. */
export const LINE = 'data-markblink-line'

export function lines(md: MarkdownIt): void {
  md.core.ruler.push('lines', ({ tokens }) => {
    const parts = tokens.filter(({ map, type, hidden }) => map && type !== 'inline' && !hidden)
    parts.forEach((token, i) => {
      const start = token.map![0]
      // A list and its first item start on the same line, which the inner one tells.
      if (parts[i + 1]?.map![0] === start) return
      // The text of a code block begins below its fence.
      const line = start + (token.type === 'fence' ? 2 : 1)
      if (token.type === 'html_block')
        token.content = token.content.replace(/^\s*<[a-z][\w-]*(?=[\s/>])/i, `$& ${LINE}="${line}"`)
      else token.attrSet(LINE, String(line))
    })
  })
}

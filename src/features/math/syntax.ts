import type { MarkdownIt, Token } from 'markdown-it'

/**
 * `$inline$`, `` $`inline`$ ``, `$$display$$` and fenced `math`, by GitHub's rules, so that a price
 * such as $5 stays a price.
 */
export function mathSyntax(md: MarkdownIt): void {
  md.inline.ruler.after('escape', 'math', (state, silent) => {
    const { src, pos } = state
    if (src[pos] !== '$') return false
    const match = matchInline(src.slice(pos))
    if (!match) return false
    if (!silent) {
      const token = state.push(match.display ? 'math_block' : 'math_inline', '', 0)
      token.content = match.tex
    }
    state.pos += match.length
    return true
  })

  md.block.ruler.before(
    'fence',
    'math',
    (state, startLine, endLine, silent) => {
      const line = (n: number) =>
        state.src.slice(state.bMarks[n]! + state.tShift[n]!, state.eMarks[n])
      if (state.sCount[startLine]! - state.blkIndent >= 4) return false
      const first = line(startLine)
      if (!first.startsWith('$$')) return false

      const lines = [first.slice(2)]
      let last = startLine
      while (!lines.at(-1)!.trimEnd().endsWith('$$')) {
        last++
        if (last >= endLine || state.sCount[last]! < state.blkIndent) return false
        lines.push(line(last))
      }
      const tex = lines.join('\n').trimEnd().slice(0, -2)
      if (!tex.trim() || tex.includes('$$')) return false
      if (silent) return true

      const token = state.push('math_block', '', 0)
      token.content = tex
      token.map = [startLine, last + 1]
      token.block = true
      state.line = last + 1
      return true
    },
    { alt: ['paragraph', 'blockquote', 'list'] },
  )

  const { escapeHtml } = md.utils
  const block = (token: Token) => {
    token.attrJoin('class', 'math math-display')
    return `<div${md.renderer.renderAttrs(token)}>${escapeHtml(token.content.trim())}</div>\n`
  }
  md.renderer.rules.math_inline = (tokens, i) =>
    `<span class="math">${escapeHtml(tokens[i]!.content)}</span>`
  md.renderer.rules.math_block = (tokens, i) => {
    const { block: isBlock, content } = tokens[i]!
    // A `div` would end the paragraph that this is part of.
    return isBlock
      ? block(tokens[i]!)
      : `<span class="math math-display">${escapeHtml(content.trim())}</span>`
  }

  const fence = md.renderer.rules.fence!
  md.renderer.rules.fence = (tokens, i, ...rest) =>
    tokens[i]!.info.trim() === 'math' ? block(tokens[i]!) : fence(tokens, i, ...rest)
}

interface InlineMath {
  tex: string
  length: number
  display: boolean
}

function matchInline(text: string): InlineMath | null {
  const display = /^\$\$((?:\\[\s\S]|[^\\$])+)\$\$/.exec(text)
  if (display) return { tex: display[1]!, length: display[0].length, display: true }
  const code = /^\$`([^`]+)`\$/.exec(text)
  if (code) return { tex: code[1]!, length: code[0].length, display: false }
  const inline = /^\$(?![\s$])((?:\\[\s\S]|[^\\$])*?(?:\\[^\s]|[^\\$\s]))\$(?![\d$])/.exec(text)
  return inline && { tex: inline[1]!, length: inline[0].length, display: false }
}

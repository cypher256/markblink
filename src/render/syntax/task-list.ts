import type { MarkdownIt } from 'markdown-it'

const MARKER = /^\[([ xX])\][ \t\u00a0]+/

/** `- [ ] to do` and `- [x] done`. */
export function taskList(md: MarkdownIt): void {
  md.core.ruler.after('inline', 'task-list', ({ tokens, Token }) => {
    tokens.forEach((token, i) => {
      const item = tokens[i - 2]
      const isItemText =
        token.type === 'inline' &&
        tokens[i - 1]?.type === 'paragraph_open' &&
        item?.type === 'list_item_open'
      const first = token.children?.[0]
      const marker = isItemText && first?.type === 'text' ? MARKER.exec(first.content) : null
      if (!marker || !first) return

      first.content = first.content.slice(marker[0].length)
      const checkbox = new Token('task_checkbox', 'input', 0)
      checkbox.attrSet('type', 'checkbox')
      checkbox.attrSet('disabled', '')
      if (marker[1] !== ' ') checkbox.attrSet('checked', '')
      token.children?.unshift(checkbox)
      item?.attrJoin('class', 'task-list-item')
    })
  })
  md.renderer.rules.task_checkbox = (tokens, i, options, _env, self) =>
    self.renderToken(tokens, i, options) + ' '
}

import type { MarkdownIt } from 'markdown-it'

export const ALERT_KINDS = ['note', 'tip', 'important', 'warning', 'caution'] as const
export type AlertKind = (typeof ALERT_KINDS)[number]
export type AlertTitles = Record<AlertKind, string>

const MARKER = /^\[!(note|tip|important|warning|caution)\][ \t]*$/i

/** `> [!NOTE]` and the other alerts GitHub supports. */
export function alert(md: MarkdownIt, titles: AlertTitles): void {
  md.core.ruler.after('inline', 'alert', ({ tokens, Token }) => {
    for (let i = tokens.length - 1; i >= 0; i--) {
      const quote = tokens[i]
      const paragraph = tokens[i + 1]
      const text = tokens[i + 2]
      if (quote?.type !== 'blockquote_open' || paragraph?.type !== 'paragraph_open') continue
      const children = text?.children
      const kind = MARKER.exec(text?.content.split('\n', 1)[0] ?? '')?.[1]?.toLowerCase() as
        AlertKind | undefined
      if (!children || !kind) continue

      quote.attrJoin('class', `alert alert-${kind}`)
      const title = new Token('alert_title', 'p', 0)
      title.content = titles[kind]
      title.attrSet('class', 'alert-title')
      title.map = paragraph.map

      // Drop the marker line, and the whole paragraph when nothing else is in it.
      const lineEnd = children.findIndex(({ type }) => type === 'softbreak' || type === 'hardbreak')
      if (lineEnd < 0) tokens.splice(i + 1, 3, title)
      else {
        children.splice(0, lineEnd + 1)
        if (paragraph.map) paragraph.map = [paragraph.map[0] + 1, paragraph.map[1]]
        tokens.splice(i + 1, 0, title)
      }
    }
  })
  md.renderer.rules.alert_title = (tokens, i) =>
    `<p${md.renderer.renderAttrs(tokens[i]!)}>${md.utils.escapeHtml(tokens[i]!.content)}</p>\n`
}

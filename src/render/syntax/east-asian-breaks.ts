import type { MarkdownIt, Token } from 'markdown-it'

// Hangul is left out on purpose: Korean separates words with spaces.
const NO_SPACE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u3000-\u303f\u30fb\u30fc\uff01-\uff9f\uffe0-\uffee]/u

/**
 * Chinese and Japanese do not put spaces between words, so a line break inside a sentence must not
 * turn into one.
 */
export function eastAsianBreaks(md: MarkdownIt): void {
  md.core.ruler.after('inline', 'east-asian-breaks', ({ tokens }) => {
    for (const { children } of tokens) {
      if (!children?.some(({ type }) => type === 'softbreak')) continue
      children.forEach((token, i) => {
        if (token.type !== 'softbreak') return
        const before = [...(nearestText(children, i, -1) ?? '')].at(-1)
        const after = [...(nearestText(children, i, 1) ?? '')][0]
        if (before && after && NO_SPACE.test(before) && NO_SPACE.test(after)) {
          token.type = 'text'
          token.content = ''
        }
      })
    }
  })
}

/** Looks past marks such as `**` for the text next to a line break. */
function nearestText(tokens: Token[], from: number, step: 1 | -1): string | undefined {
  for (let i = from + step; ; i += step) {
    const token = tokens[i]
    if (!token || token.type === 'softbreak' || token.type === 'hardbreak') return undefined
    if (token.content) return token.type === 'text' ? token.content : undefined
  }
}

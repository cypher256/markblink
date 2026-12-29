/** What a line of Markdown is made of. `null` is plain text. */
export type Token = [kind: 'title' | 'mark' | 'code' | 'link' | 'strong' | null, text: string]

export interface Fence {
  character: string
  length: number
}

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/

/** The code block that is open after a line. */
export function nextFence(line: string, open: Fence | null): Fence | null {
  const [, marks, rest] = FENCE.exec(line) ?? []
  if (!marks) return open
  const fence = { character: marks[0]!, length: marks.length }
  if (!open) return fence.character === '`' && rest!.includes('`') ? null : fence
  const closes = fence.character === open.character && fence.length >= open.length && !rest!.trim()
  return closes ? null : open
}

const INLINE = /(`+)(?!`).+?(?<!`)\1(?!`)|\*\*(?=\S).+?\*\*|!?\[[^\]]*\]\([^)]*\)|<[^>\s][^>]*>/g

/** Looking for parts in a longer line, such as a picture inside the text, could take too long. */
const LONGEST = 5000

/**
 * Finds the parts of a line that get a color. This looks at single lines, which is not all of
 * Markdown, but costs next to nothing.
 */
export function readLine(line: string, open: Fence | null): Token[] {
  if (line.length > LONGEST) return [[null, line]]
  if (open || nextFence(line, null)) return [['code', line]]
  if (/^ {0,3}#{1,6}(\s|$)/.test(line)) return [['title', line]]
  if (/^ {0,3}([-*_])( *\1){2,} *$/.test(line)) return [['mark', line]]
  const start = /^\s*(?:>\s?)*(?:(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s)?)?/.exec(line)![0]
  const tokens: Token[] = start.trim() ? [['mark', start]] : start ? [[null, start]] : []
  const text = line.slice(start.length)
  let end = 0
  for (const { 0: part, index } of text.matchAll(INLINE)) {
    if (index > end) tokens.push([null, text.slice(end, index)])
    const kind = part[0] === '`' ? 'code' : part[0] === '*' ? 'strong' : 'link'
    tokens.push([kind, part])
    end = index + part.length
  }
  if (end < text.length) tokens.push([null, text.slice(end)])
  return tokens
}

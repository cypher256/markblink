import { load } from 'js-yaml'
import { parse } from 'smol-toml'

export interface FrontMatter {
  /** The settings as written, without the fences. */
  source: string
  data: Record<string, unknown>
}

export interface SplitDocument {
  frontMatter: FrontMatter | null
  body: string
}

const FENCED = /^(---|\+\+\+)[ \t]*\n([\s\S]*?)(?:\n)?^\1[ \t]*(?:\n|$)/m

/**
 * Splits the settings at the top of a document from its body.
 *
 * A document may also simply start with a horizontal rule, so the block counts as settings only
 * when it really parses as a set of keys and values.
 */
export function splitFrontMatter(document: string): SplitDocument {
  const text = document.replace(/\r\n?/g, '\n')
  const match = /^(?:---|\+\+\+)/.test(text) ? FENCED.exec(text) : null
  if (match?.index !== 0) return { frontMatter: null, body: text }

  const source = match[2] ?? ''
  const data = parseSettings(source, match[1] === '+++' ? 'toml' : 'yaml')
  if (!data) return { frontMatter: null, body: text }
  return { frontMatter: { source, data }, body: text.slice(match[0].length) }
}

function parseSettings(source: string, format: 'yaml' | 'toml'): Record<string, unknown> | null {
  try {
    const data: unknown = format === 'toml' ? parse(source) : load(source)
    const isMap = typeof data === 'object' && data !== null && !Array.isArray(data)
    return isMap && Object.keys(data).length > 0 ? (data as Record<string, unknown>) : null
  } catch {
    return null
  }
}

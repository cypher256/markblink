import hljs from 'highlight.js/lib/core'
import { languages } from './languages'

const names = new Map<string, string>()
for (const [name, { aliases = '' }] of Object.entries(languages))
  for (const alias of [name, ...aliases.split(' ')]) if (alias) names.set(alias, name)

/** Prepares a language, and those that can appear inside it, when it is used for the first time. */
async function prepare(name: string): Promise<void> {
  if (hljs.getLanguage(name)) return
  const { load, inside = '' } = languages[name]!
  hljs.registerLanguage(name, (await load()).default)
  await Promise.all(inside.split(' ').map((other) => other && prepare(other)))
}

/** Answers with HTML, or with `null` for an unknown language. */
export async function highlight(code: string, language: string): Promise<string | null> {
  const name = names.get(language.toLowerCase())
  if (!name) return null
  await prepare(name)
  return hljs.highlight(code, { language: name }).value
}

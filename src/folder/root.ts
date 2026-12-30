import { isTooHigh } from './home'
import { arrangeFolder, parseFolder } from './list'

export interface Candidate {
  url: string
  /** The page Chrome makes for the folder, or `null` when it cannot be read. */
  html: string | null
}

const has = (html: string | null, names: string) =>
  html !== null && new RegExp(String.raw`<script>addRow\("(?:${names})",`).test(html)

const REPOSITORY = String.raw`\.git|\.hg|\.svn|\.jj`
const PROJECT = [
  String.raw`\.obsidian|\.vscode|\.idea`,
  String.raw`package\.json|pyproject\.toml|Cargo\.toml|go\.mod|pom\.xml|build\.gradle|Gemfile`,
  String.raw`composer\.json|mkdocs\.yml|book\.toml|_config\.yml`,
].join('|')

/**
 * Chooses the top of the tree from the folder of a document and those above it, the nearest first:
 * a repository, else what looks like a project, else the highest folder that can be reached through
 * folders with Markdown in them, as in a collection of notes.
 */
export function chooseRoot(folders: Candidate[]): string {
  const [start, ...above] = folders.filter(({ url }, i) => i === 0 || !isTooHigh(url))
  const all = [start!, ...above]
  const marked =
    all.find(({ html }) => has(html, REPOSITORY)) ?? all.find(({ html }) => has(html, PROJECT))
  if (marked) return marked.url
  let root = start!.url
  for (const { url, html } of above) {
    if (html === null || arrangeFolder(parseFolder(html, url)).documents.length === 0) break
    root = url
  }
  return root
}

/** How far up to look for the folder of a project: the folder of the document and eight above. */
const LEVELS = 9

/** The folder of the project that a document is in. */
export async function findRoot(
  address: string,
  read: (folder: string) => Promise<string | null>,
): Promise<string> {
  const folders: string[] = []
  let folder = new URL('./', address).href
  while (folders.length < LEVELS && folders.at(-1) !== folder) {
    folders.push(folder)
    folder = new URL('../', folder).href
  }
  const pages = await Promise.all(folders.map(read))
  return chooseRoot(folders.map((url, i) => ({ url, html: pages[i] ?? null })))
}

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

/** Home folders and disks hold much more than one project. */
const HOMES = String.raw`(?:users|home)(?:\/[^/]+)?`
const DISKS = String.raw`(?:volumes|mnt)(?:\/[^/]+)?|(?:run\/)?media(?:\/[^/]+){0,2}`
const TOO_HIGH = new RegExp(String.raw`^file:\/\/\/(?:[a-z]:\/)?(?:(?:${HOMES}|${DISKS})\/)?$`, 'i')
const isTooHigh = (url: string) => TOO_HIGH.test(url)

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

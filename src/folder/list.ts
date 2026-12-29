import { MARKDOWN_EXTENSION } from '../detect/detect'

export interface Entry {
  name: string
  href: string
  folder: boolean
}

export interface FolderList {
  folders: Entry[]
  documents: Entry[]
  others: Entry[]
}

/** Sorts what is in a folder: `2.md` comes before `10.md`. */
export function arrangeFolder(entries: Entry[]): FolderList {
  const { compare } = new Intl.Collator(undefined, { numeric: true })
  const sorted = entries.toSorted((a, b) => compare(a.name, b.name))
  const files = sorted.filter(({ folder }) => !folder)
  const isDocument = ({ name }: Entry) => MARKDOWN_EXTENSION.test(name)
  return {
    folders: sorted.filter(({ folder }) => folder),
    documents: files.filter(isDocument),
    others: files.filter((entry) => !isDocument(entry)),
  }
}

/** Reads the entries from the page that Chrome makes for a local folder. */
export function parseFolder(html: string, base: string): Entry[] {
  const string = String.raw`"(?:[^"\\]|\\.)*"`
  const row = new RegExp(String.raw`<script>addRow\((${string}),(${string}),([01]),`, 'g')
  return [...html.matchAll(row)]
    .map(([, name, address, folder]) => ({
      name: JSON.parse(name!) as string,
      href: new URL(`./${JSON.parse(address!)}${folder === '1' ? '/' : ''}`, base).href,
      folder: folder === '1',
    }))
    .filter(({ name }) => !name.startsWith('.'))
}

export function buildFileList(entries: Entry[], current?: string): HTMLUListElement {
  const list = document.createElement('ul')
  list.className = 'files'
  for (const { name, href, folder } of entries) {
    const link = document.createElement('a')
    link.href = href
    link.textContent = folder ? `${name}/` : name
    link.dir = 'auto'
    if (folder) link.className = 'folder'
    if (href === current) link.ariaCurrent = 'page'
    list.appendChild(document.createElement('li')).append(link)
  }
  return list
}

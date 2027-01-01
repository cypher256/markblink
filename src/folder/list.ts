import { MARKDOWN_EXTENSION } from '../detect/detect'

export interface Entry {
  name: string
  href: string
  folder: boolean
  /** When a file was last changed. */
  time?: number
  /** In bytes. */
  size?: number
  /** The size and the time of a file. Without one, the file may still be changing. */
  stamp?: string
}

export interface FolderList {
  folders: Entry[]
  documents: Entry[]
  others: Entry[]
}

let collator: Intl.Collator | undefined

/** `2.md` comes before `10.md`. */
export function compare(a: string, b: string): number {
  // Making one takes longer than showing a short document, and most pages compare no names.
  collator ??= new Intl.Collator(undefined, { numeric: true })
  return collator.compare(a, b)
}

export function arrangeFolder(entries: Entry[]): FolderList {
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
  const row = new RegExp(
    String.raw`<script>addRow\((${string}),(${string}),([01]),(\d+),${string},(\d+)`,
    'g',
  )
  return [...html.matchAll(row)]
    .map(([, name, address, folder, size, time]) => ({
      name: JSON.parse(name!) as string,
      href: new URL(`./${JSON.parse(address!)}${folder === '1' ? '/' : ''}`, base).href,
      folder: folder === '1',
      ...(folder === '0' && { size: Number(size), time: Number(time) * 1000 }),
      // Times have whole seconds, so a file that was just saved may change again unnoticed.
      ...(folder === '0' && Date.now() / 1000 - Number(time) > 3 && { stamp: `${size} ${time}` }),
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

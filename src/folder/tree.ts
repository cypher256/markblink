import { request } from '../messages'
import { decode } from '../view/decode'
import { stepsTo } from '../view/location'
import { arrangeFolder, type FolderList, parseFolder } from './list'
import { chooseRoot } from './root'

const text = (name: string, value?: string) => chrome.i18n.getMessage(name, value)

/** How far up to look for the folder of a project: the folder of the document and eight above. */
const LEVELS = 9
/** The filter looks into at most this many folders. */
const FOLDERS = 1500
const AT_ONCE = 8
const SKIPPED = /\/(?:node_modules|bower_components|__pycache__)\/$/

/** Kept for the tab, so that the tree looks the same after opening the next document. */
interface State {
  root?: string
  open: string[]
  filter: string
  scroll: number
}
const KEY = 'markblink-tree'

/** The folders around a local document, read only when they are opened. */
export class FolderTree {
  readonly element = document.createElement('div')
  readonly #current = location.href.split('#', 1)[0]!
  readonly #head = document.createElement('div')
  readonly #filter = document.createElement('input')
  readonly #list = document.createElement('div')
  readonly #status = document.createElement('p')
  readonly #folders = new Map<string, Promise<FolderList | null>>()
  readonly #state = readState()
  #turn = 0
  #searches = 0

  constructor() {
    this.element.className = 'tree'
    this.#head.className = 'tree-head'
    this.#filter.type = 'search'
    this.#filter.placeholder = text('treeFilter')
    this.#filter.setAttribute('aria-label', text('treeFilter'))
    if (this.#isElsewhere()) this.#state.filter = ''
    this.#filter.value = this.#state.filter
    this.#filter.addEventListener('input', () => {
      this.#state.filter = this.#filter.value
      // Before the top is known, the filter waits for it.
      if (this.#state.root) void this.#draw()
    })
    this.#status.setAttribute('role', 'status')
    this.element.append(this.#head, this.#filter, this.#status, this.#list)
    addEventListener('pagehide', () => {
      if (this.element.isConnected) this.#state.scroll = this.element.parentElement!.scrollTop
      writeState(this.#state)
    })
  }

  /**
   * The filter stays while the reader opens one of its documents after the other. It has done its
   * work when the tab goes on to a document that it would hide.
   */
  #isElsewhere(): boolean {
    const { root, filter } = this.#state
    const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
    if (navigation!.type !== 'navigate') return false
    return (
      !root || !this.#current.startsWith(root) || !isFound(this.#current, root, wordsOf(filter))
    )
  }

  /** Reads the folders again, because they change on their own. */
  async show(): Promise<void> {
    this.#folders.clear()
    const { root } = this.#state
    if (!root || !this.#current.startsWith(root)) {
      const search = ++this.#searches
      const found = await findRoot(this.#current)
      if (search !== this.#searches) return
      this.#state.root = found
      this.#state.open = []
      this.#state.scroll = 0
    }
    await this.#draw()
    this.element.parentElement?.scrollTo(0, this.#state.scroll)
    const current = this.#list.querySelector('[aria-current]')
    const panel = this.element.parentElement
    if (!current || !panel) return
    const { top, bottom } = current.getBoundingClientRect()
    const box = panel.getBoundingClientRect()
    if (top < box.top || bottom > box.bottom) panel.scrollTop += top - box.top - box.height / 2
  }

  #read(folder: string): Promise<FolderList | null> {
    let list = this.#folders.get(folder)
    if (!list) {
      list = request('folder', { url: folder }).then((html) =>
        // Chrome may also show a folder that it cannot read as an empty one.
        !html?.includes('<script>addRow(') ? null : arrangeFolder(parseFolder(html, folder)),
      )
      this.#folders.set(folder, list)
    }
    return list
  }

  async #draw(): Promise<void> {
    const turn = ++this.#turn
    const root = this.#state.root!
    this.#drawHead(root)
    const words = wordsOf(this.#filter.value)
    if (words.length > 0) return this.#search(root, words, turn)
    const list = await this.#buildFolder(root)
    if (turn !== this.#turn) return
    this.#status.textContent = ''
    this.#list.replaceChildren(list)
  }

  #drawHead(root: string): void {
    const up = document.createElement('button')
    up.type = 'button'
    up.className = 'text-button'
    up.textContent = '↑'
    up.title = text('parentFolder')
    up.setAttribute('aria-label', text('parentFolder'))
    up.disabled = root === 'file:///'
    up.addEventListener('click', () => {
      this.#state.open.push(root)
      this.#startAt(new URL('../', root).href)
    })
    const name = document.createElement('a')
    name.href = root
    name.title = text('wholeFolder')
    name.textContent = nameOf(root)
    name.dir = 'auto'
    this.#head.replaceChildren(up, name)
  }

  #startAt(folder: string): void {
    this.#state.root = folder
    void this.#draw()
    this.element.parentElement?.scrollTo(0, 0)
  }

  /** On the row of a folder, the way down that the arrow above the tree is for the way up. */
  #topButton(name: string, href: string): HTMLButtonElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'tree-top'
    button.title = text('topFolder')
    button.setAttribute('aria-label', `${text('topFolder')}: ${name}`)
    button.addEventListener('click', () => this.#startAt(href))
    return button
  }

  async #buildFolder(folder: string): Promise<HTMLElement> {
    const content = await this.#read(folder)
    if (!content || content.folders.length + content.documents.length === 0) {
      const empty = document.createElement('p')
      empty.textContent = text(content ? 'treeEmpty' : 'treeUnreadable')
      return empty
    }
    const list = document.createElement('ul')
    list.className = 'files'
    const rows = content.folders.map(async ({ name, href }) => {
      const open = this.#current.startsWith(href) || this.#state.open.includes(href)
      return this.#buildRow(name, href, open ? await this.#buildFolder(href) : null)
    })
    list.append(...(await Promise.all(rows)))
    for (const { name, href } of content.documents) list.append(this.#buildDocument(name, href))
    return list
  }

  #buildRow(name: string, href: string, content: HTMLElement | null): HTMLElement {
    const details = document.createElement('details')
    const summary = document.createElement('summary')
    summary.textContent = name
    summary.dir = 'auto'
    details.append(summary)
    if (content) details.append(content)
    details.open = content !== null
    let wasOpen = details.open
    details.addEventListener('toggle', async () => {
      const { open } = details
      const isChange = open !== wasOpen
      wasOpen = open
      this.#state.open = this.#state.open.filter((other) => other !== href)
      if (open) this.#state.open.push(href)
      // The tree was drawn anew while the reader pressed this folder.
      if (isChange && !details.isConnected) return void this.#draw()
      if (open && details.childElementCount === 1) {
        const built = await this.#buildFolder(href)
        if (details.childElementCount === 1) details.append(built)
      }
    })
    const row = document.createElement('li')
    row.append(details, this.#topButton(name, href))
    return row
  }

  #buildDocument(name: string, href: string): HTMLElement {
    const link = document.createElement('a')
    link.href = href
    link.textContent = link.title = name
    link.dir = 'auto'
    if (href === this.#current) link.ariaCurrent = 'page'
    const row = document.createElement('li')
    row.append(link)
    return row
  }

  /** Looks into all folders, also closed ones, and shows what it has found so far. */
  async #search(root: string, words: string[], turn: number): Promise<void> {
    const found = new Map<string, FolderList>()
    const waiting = [root]
    let count = 0
    let shown = 0
    const show = (done: boolean) => {
      shown = performance.now()
      const list = this.#buildFound(root, root, words, found)
      this.#status.textContent = !done
        ? text('treeSearching')
        : waiting.length > 0
          ? text('treeLimit', String(count))
          : list
            ? ''
            : text('treeNothing')
      this.#list.replaceChildren(...(list ? [list] : []))
    }
    // Several at once, and one that is slow to answer must not hold up the others.
    const reading = new Set<Promise<void>>()
    while (reading.size > 0 || (waiting.length > 0 && count < FOLDERS)) {
      while (reading.size < AT_ONCE && waiting.length > 0 && count < FOLDERS) {
        const folder = waiting.shift()!
        count++
        const task: Promise<void> = this.#read(folder).then((list) => {
          reading.delete(task)
          if (!list) return
          found.set(folder, list)
          waiting.push(
            ...list.folders.map(({ href }) => href).filter((href) => !SKIPPED.test(href)),
          )
        })
        reading.add(task)
      }
      await Promise.race([...reading, new Promise((resolve) => setTimeout(resolve, 200))])
      if (turn !== this.#turn) return
      if (performance.now() - shown > 200) show(false)
    }
    show(true)
  }

  #buildFound(
    root: string,
    folder: string,
    words: string[],
    found: Map<string, FolderList>,
  ): HTMLElement | null {
    const content = found.get(folder)
    if (!content) return null
    const rows: HTMLElement[] = content.folders.flatMap(({ name, href }) => {
      const inside = this.#buildFound(root, href, words, found)
      if (!inside) return []
      const details = document.createElement('details')
      const summary = document.createElement('summary')
      summary.textContent = name
      summary.dir = 'auto'
      details.open = true
      details.append(summary, inside)
      const row = document.createElement('li')
      row.append(details, this.#topButton(name, href))
      return [row]
    })
    for (const { name, href } of content.documents) {
      if (isFound(href, root, words)) rows.push(this.#buildDocument(name, href))
    }
    if (rows.length === 0) return null
    const list = document.createElement('ul')
    list.className = 'files'
    list.append(...rows)
    return list
  }
}

/** File names on a Mac can hold letters and their marks apart, unlike what a keyboard types. */
const normalize = (value: string) => value.normalize('NFKC').toLowerCase()

const wordsOf = (filter: string) => normalize(filter).split(/\s+/).filter(Boolean)

/** Whether every word is somewhere in the path below the top of the tree. */
function isFound(address: string, root: string, words: string[]): boolean {
  const path = normalize(decode(address.slice(root.length)))
  return words.every((word) => path.includes(word))
}

const nameOf = (folder: string) => stepsTo(folder).at(-1)!.name

/** The best top for the tree, from the folders around a document. */
async function findRoot(address: string): Promise<string> {
  const folders: string[] = []
  let folder = new URL('./', address).href
  while (folders.length < LEVELS && folders.at(-1) !== folder) {
    folders.push(folder)
    folder = new URL('../', folder).href
  }
  const pages = await Promise.all(folders.map((url) => request('folder', { url })))
  return chooseRoot(folders.map((url, i) => ({ url, html: pages[i] ?? null })))
}

function readState(): State {
  const first: State = { open: [], filter: '', scroll: 0 }
  try {
    return { ...first, ...(JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Partial<State>) }
  } catch {
    return first
  }
}

function writeState(state: State): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // The page may not store anything. The tree then starts anew.
  }
}

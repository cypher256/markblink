import { request } from '../messages'
import { stepsTo } from '../view/location'
import { decode } from '../view/decode'
import { type Goal, leaveGoal } from '../view/goal'
import { arrangeFolder, compare, type Entry, type FolderList, parseFolder } from './list'
import { chooseRoot } from './root'
import {
  type Found,
  type Hit,
  type Query,
  type Results,
  SEARCH,
  wordsNotIn,
  wordsOf,
} from './search'

const text = (name: string, value?: string | string[]) => chrome.i18n.getMessage(name, value)

/** How far up to look for the folder of a project: the folder of the document and eight above. */
const LEVELS = 9

/** How long to wait before looking for changed files again, in milliseconds, at the least. */
const PAUSE = 10_000
/** Looking takes seconds in a very large folder, so rest so many times longer than that. */
const REST = 100

/** Kept for the tab, so that the tree looks the same after opening the next document. */
interface State {
  root?: string
  open: string[]
  filter: string
  scroll: number
  /** The document that the reader has opened from what was found. */
  goal?: string
}
const KEY = 'markblink-tree'

/** The folders around a local document, read only when they are opened. */
export class FolderTree {
  readonly element = document.createElement('div')
  readonly #current = location.href.split('#', 1)[0]!
  /** What is shown: the document of the page, or another file. */
  #shown = this.#current
  readonly #head = document.createElement('div')
  readonly #filter = document.createElement('input')
  readonly #list = document.createElement('div')
  readonly #status = document.createElement('p')
  readonly #folders = new Map<string, Promise<FolderList | null>>()
  readonly #state = readState()
  #turn = 0
  #searches = 0
  #port: chrome.runtime.Port | undefined
  /** Draws the answer to the last query. */
  #answer: ((results: Results) => void) | undefined
  /** What was found and is on the page. */
  #drawn = ''
  #timer = 0

  constructor(
    private readonly reach: (goal: Goal | null) => void,
    private readonly openFile: (url: string | undefined) => void,
  ) {
    this.element.className = 'tree'
    this.#head.className = 'tree-head'
    this.#filter.type = 'search'
    this.#filter.placeholder = text('treeFilter')
    this.#filter.title = text('treeFilterHelp')
    this.#filter.setAttribute('aria-label', text('treeFilterHelp'))
    if (this.#isElsewhere()) this.#state.filter = ''
    delete this.#state.goal
    this.#filter.value = this.#state.filter
    this.#filter.addEventListener('input', () => {
      this.#state.filter = this.#filter.value
      // Before the top is known, the filter waits for it.
      if (this.#state.root) void this.#draw()
      if (this.#filter.value.trim()) return
      this.reach(null)
      this.#port?.disconnect()
      this.#port = undefined
    })
    // The reader comes back to search, and the files may have changed.
    this.#filter.addEventListener('focus', () => {
      if (this.#answer) this.#lookAgain()
    })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !this.element.isConnected || !this.#state.root) return
      this.#folders.clear()
      if (this.#answer) this.#lookAgain()
      else void this.#draw()
    })
    this.#status.setAttribute('role', 'status')
    this.element.append(this.#head, this.#filter, this.#status, this.#list)
    addEventListener('pagehide', () => {
      if (this.element.isConnected) this.#state.scroll = this.element.parentElement!.scrollTop
      // Chrome tells about a folder a moment after it was pressed, which may be too late.
      for (const details of this.#list.querySelectorAll<HTMLDetailsElement>('[data-folder]'))
        this.#remember(details)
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
    if (navigation!.type !== 'navigate' || this.#state.goal === this.#current) return false
    return (
      !root ||
      !this.#current.startsWith(root) ||
      wordsNotIn(this.#current, root, wordsOf(filter)).length > 0
    )
  }

  setCurrent(url: string): void {
    this.#shown = url
    for (const link of this.#list.querySelectorAll<HTMLAnchorElement>('li > a'))
      link.ariaCurrent = link.href === url ? 'page' : null
  }

  search(text: string): void {
    this.#filter.value = this.#state.filter = text
    if (this.element.isConnected && this.#state.root) void this.#draw(true)
  }

  focus(): void {
    this.#filter.focus()
    this.#filter.select()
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
      this.#state.scroll = 0
    }
    await this.#draw(true)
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

  async #draw(again = false): Promise<void> {
    clearTimeout(this.#timer)
    const turn = ++this.#turn
    const root = this.#state.root!
    this.#drawHead(root)
    const words = wordsOf(this.#filter.value)
    if (words.length > 0) return this.#find({ id: turn, root, words, again })
    this.#answer = undefined
    this.#drawn = ''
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

  #remember({ open, dataset }: HTMLDetailsElement): void {
    const folder = dataset.folder!
    this.#state.open = this.#state.open.filter((other) => other !== folder)
    if (open) this.#state.open.push(folder)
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
    const { folders = [], documents = [], others = [] } = content ?? {}
    if (folders.length + documents.length + others.length === 0) {
      const empty = document.createElement('p')
      empty.textContent = text(content ? 'treeEmpty' : 'treeUnreadable')
      return empty
    }
    const list = document.createElement('ul')
    list.className = 'files'
    const rows = folders.map(async ({ name, href }) => {
      const open = this.#current.startsWith(href) || this.#state.open.includes(href)
      return this.#buildRow(name, href, open ? await this.#buildFolder(href) : null)
    })
    list.append(...(await Promise.all(rows)))
    for (const { name, href } of documents) list.append(this.#buildDocument(name, href))
    if (others.length > 0) {
      const isAll = folders.length + documents.length === 0
      list.append(this.#buildOthers(folder, others, isAll))
    }
    return list
  }

  #buildRow(name: string, href: string, content: HTMLElement | null): HTMLElement {
    const details = document.createElement('details')
    details.dataset.folder = href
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
      this.#remember(details)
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

  /** The files that are not Markdown, folded, because there can be many. */
  #buildOthers(folder: string, others: Entry[], isAll: boolean): HTMLElement {
    const key = `${folder}*`
    const details = document.createElement('details')
    details.className = 'others'
    details.dataset.folder = key
    const summary = document.createElement('summary')
    summary.textContent = text('otherFiles', String(others.length))
    details.append(summary)
    const fill = () => {
      if (details.childElementCount > 1) return
      const list = document.createElement('ul')
      list.className = 'files'
      for (const { name, href } of others) {
        const row = this.#buildDocument(name, href)
        row.querySelector('a')!.addEventListener('click', (event) => {
          if (isForAnotherTab(event)) return
          event.preventDefault()
          this.openFile(href)
        })
        list.append(row)
      }
      details.append(list)
    }
    const isShown = others.some(({ href }) => href === this.#shown)
    details.open = isAll || isShown || this.#state.open.includes(key)
    if (details.open) fill()
    details.addEventListener('toggle', () => {
      this.#remember(details)
      if (details.open) fill()
    })
    const row = document.createElement('li')
    row.append(details)
    return row
  }

  #buildDocument(name: string, href: string): HTMLElement {
    const link = document.createElement('a')
    link.href = href
    link.textContent = link.title = name
    link.dir = 'auto'
    if (href === this.#shown) link.ariaCurrent = 'page'
    if (href === this.#current) {
      // The document is already there, behind the file that is shown.
      link.addEventListener('click', (event) => {
        if (this.#shown === href || isForAnotherTab(event)) return
        event.preventDefault()
        this.openFile(undefined)
      })
    }
    const row = document.createElement('li')
    row.append(link)
    return row
  }

  /** Follows the files while their contents are shown, without a word when nothing has changed. */
  #lookAgain(): void {
    clearTimeout(this.#timer)
    // The next time the reader sees the tree, it looks again anyway.
    if (document.hidden || !this.element.isConnected) return
    const words = wordsOf(this.#filter.value)
    if (words.length === 0) return
    void this.#find({ id: ++this.#turn, root: this.#state.root!, words, again: true }, true)
  }

  /** Asks the background, and shows what it has found so far. Resolves with the first answer. */
  #find(query: Query, isQuiet = false): Promise<void> {
    const start = performance.now()
    return new Promise((resolve) => {
      this.#answer = ({ id, found, total, isPart, done }) => {
        if (id !== this.#turn) return
        if (done) {
          const pause = Math.max(PAUSE, (performance.now() - start) * REST)
          clearTimeout(this.#timer)
          this.#timer = window.setTimeout(() => this.#lookAgain(), pause)
        }
        if (!done && isQuiet) return
        this.#status.textContent = !done
          ? text('treeSearching')
          : isPart
            ? text('treeLimit')
            : total === 0
              ? text('treeNothing')
              : total > found.length
                ? text('treeMany', [String(found.length), String(total)])
                : ''
        // Drawing the same again would take the focus from a link.
        const drawing = JSON.stringify([query.root, query.words, found])
        if (drawing !== this.#drawn) {
          this.#drawn = drawing
          const list = found.length > 0 && this.#buildFound(query.root, query.words, found)
          this.#list.replaceChildren(...(list ? [list] : []))
        }
        resolve()
      }
      try {
        this.#port ??= this.#connect()
        this.#port.postMessage(query)
      } catch {
        // The extension was updated or removed while the page was open.
        this.#status.textContent = ''
        resolve()
      }
    })
  }

  #connect(): chrome.runtime.Port {
    const port = chrome.runtime.connect({ name: SEARCH })
    port.onMessage.addListener((results: Results) => this.#answer?.(results))
    // Chrome ends the background now and then. The next query starts it again.
    port.onDisconnect.addListener(() => {
      this.#port = undefined
      if (!this.#answer) return
      clearTimeout(this.#timer)
      this.#timer = window.setTimeout(() => this.#lookAgain(), PAUSE)
    })
    return port
  }

  #buildFound(folder: string, words: string[], found: Found[]): HTMLElement {
    const inside = new Map<string, Found[]>()
    const documents: Found[] = []
    for (const one of found) {
      const end = one.href.indexOf('/', folder.length)
      if (end < 0) {
        documents.push(one)
        continue
      }
      const href = one.href.slice(0, end + 1)
      if (!inside.get(href)?.push(one)) inside.set(href, [one])
    }
    const list = document.createElement('ul')
    list.className = 'files'
    for (const [href, name] of inOrder([...inside.keys()])) {
      const details = document.createElement('details')
      const summary = document.createElement('summary')
      details.open = true
      const content = inside.get(href)!
      // Folders with nothing else in them share a row, which leaves more room for the text.
      const end = wayInto(href, content)
      summary.textContent = `${name}${decode(end.slice(href.length - 1, -1))}`
      summary.dir = 'auto'
      details.append(summary, this.#buildFound(end, words, content))
      const row = document.createElement('li')
      row.append(details, this.#topButton(summary.textContent, end))
      list.append(row)
    }
    const byAddress = new Map(documents.map((one) => [one.href, one]))
    for (const [href, name] of inOrder([...byAddress.keys()])) {
      const { hits, more } = byAddress.get(href)!
      const row = this.#buildDocument(name, href)
      this.#lead(row.querySelector('a')!, { href, words })
      if (hits.length > 0) row.append(this.#buildHits(href, words, hits, more))
      list.append(row)
    }
    return list
  }

  #buildHits(href: string, words: string[], hits: Hit[], more: number): HTMLElement {
    const box = document.createElement('div')
    box.className = 'hits'
    for (const { line, text, marks } of hits) {
      const link = document.createElement('a')
      link.href = href
      link.title = text
      link.dir = 'auto'
      let end = 0
      for (const [from, to] of marks) {
        const mark = document.createElement('mark')
        mark.textContent = text.slice(from, to)
        link.append(text.slice(end, from), mark)
        end = to
      }
      link.append(text.slice(end))
      this.#lead(link, { href, words, line })
      box.append(link)
    }
    if (more > 0) {
      const rest = document.createElement('p')
      rest.textContent = text('treeMore', String(more))
      box.append(rest)
    }
    return box
  }

  /** Lets a link go to what was found in its document. */
  #lead(link: HTMLAnchorElement, goal: Goal): void {
    link.addEventListener('click', (event) => {
      // Another tab opens the document as usual.
      if (isForAnotherTab(event)) return
      if (goal.href === this.#current) {
        event.preventDefault()
        this.reach(goal)
        return
      }
      this.#state.goal = goal.href
      leaveGoal(goal)
    })
  }
}

const isForAnotherTab = (event: MouseEvent) =>
  event.ctrlKey || event.metaKey || event.shiftKey || event.altKey

const nameOf = (folder: string) => stepsTo(folder).at(-1)!.name

/** The deepest folder that has all of the documents in it. */
function wayInto(folder: string, found: Found[]): string {
  let way = folder
  for (;;) {
    const next = found[0]!.href.indexOf('/', way.length) + 1
    const deeper = found[0]!.href.slice(0, next)
    if (next === 0 || !found.every(({ href }) => href.startsWith(deeper))) return way
    way = deeper
  }
}

/** Addresses and their names, sorted by name. */
const inOrder = (addresses: string[]): [string, string][] =>
  addresses
    .map((href): [string, string] => [href, nameOf(href)])
    .sort(([, a], [, b]) => compare(a, b))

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

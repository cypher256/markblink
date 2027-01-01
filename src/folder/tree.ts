import { placesOf } from '../layout'
import { type Changed, request } from '../messages'
import { stepsTo } from '../view/location'
import { button, describe } from '../view/button'
import { decode } from '../view/decode'
import { type Goal, leaveGoal } from '../view/goal'
import { ariaKeys, nameKeys } from '../view/keys'
import { nameTime } from '../view/times'
import { buildHits, isForAnotherTab } from './hits'
import { arrangeFolder, compare, type Entry, type FolderList, parseFolder } from './list'
import { findRoot } from './root'
import { isInTree, readState, writeState } from './tree-state'
import { type Found, type Query, type Results, SEARCH, wordsNotIn, wordsOf } from './search'

const text = (name: string, value?: string | string[]) => chrome.i18n.getMessage(name, value)

/** No row of the tree is lower than this, in pixels. */
const LEAST_ROW = 20

/** As in VS Code, a search is one to remember when the reader has stopped writing for so long. */
const SETTLED = 2000

/** How long to wait before looking for changed files again, in milliseconds, at the least. */
const PAUSE = 10_000
/** Looking takes seconds in a very large folder, so rest so many times longer than that. */
const REST = 100

/** The folders around a local document, read only when they are opened. */
export class FolderTree {
  readonly element = document.createElement('div')
  readonly #current = location.href.split('#', 1)[0]!
  /** What is shown: the document of the page, or another file. */
  #shown = this.#current
  readonly #head = document.createElement('div')
  readonly #filter = document.createElement('input')
  readonly #matchCase = document.createElement('button')
  readonly #list = document.createElement('div')
  readonly #status = document.createElement('p')
  readonly #folders = new Map<string, Promise<FolderList | null>>()
  /** What was in each folder when it was last read. */
  readonly #known = new Map<string, FolderList>()
  readonly #state = readState()
  /** The documents that the reader does not know as they are, by their addresses. */
  #changed = byAddress(this.#state.changed)
  /** The folders around them. */
  #changedFolders = foldersAround(this.#changed.keys())
  readonly #readAll = button('check', 'readAll', () => void this.#takeForRead())
  /** Closed on this page. The next one opens the way to its document again. */
  readonly #closed = new Set<string>()
  #turn = 0
  #project: Promise<string> | undefined
  #port: chrome.runtime.Port | undefined
  /** Draws the answer to the last query. */
  #answer: ((results: Results) => void) | undefined
  /** What was found and is on the page. */
  #drawn = ''
  /** What was searched for, the newest last. */
  #past: Promise<string[]> = Promise.resolve([])
  /** What the reader has written before going back to an earlier search. */
  #draft: string | undefined
  #timer = 0
  #settling = 0
  /** This page has shown the tree, which starts where the reader wants it to from then on. */
  #isShown = false

  constructor(
    private readonly reach: (goal: Goal | null) => void,
    private readonly openFile: (url: string | undefined) => void,
    private readonly haveRead: () => void,
  ) {
    this.element.className = 'tree'
    this.#head.className = 'tree-head'
    this.#filter.type = 'search'
    this.#filter.placeholder = text('treeFilter')
    this.#filter.title = `${text('treeFilterHelp')} (${nameKeys('F', 'search')})\n${text('treeFilterPast')}`
    this.#filter.setAttribute('aria-keyshortcuts', ariaKeys('F', 'search'))
    this.#filter.setAttribute('aria-label', text('treeFilterHelp'))
    if (this.#isElsewhere()) this.#state.filter = ''
    delete this.#state.goal
    this.#filter.value = this.#state.filter
    // Chrome would show a list of its own over the tree.
    this.#filter.autocomplete = 'off'
    this.#filter.addEventListener('input', (event) => {
      this.#draft = undefined
      this.#filterChanged()
      // Japanese or Chinese is not written yet while the reader chooses its characters.
      if ((event as InputEvent).isComposing) clearTimeout(this.#settling)
      else this.#settle()
    })
    this.#filter.addEventListener('compositionend', () => this.#settle())
    // The reader comes back to search, and the files may have changed.
    this.#filter.addEventListener('focus', () => {
      this.#keepSearch()
      if (this.#answer) this.lookAgain()
    })
    this.#filter.addEventListener('blur', () => {
      this.#filter.placeholder = text('treeFilter')
      this.#keepSearch(this.#filter.value.trim())
    })
    this.#filter.addEventListener('keydown', (event) => {
      const { key, isComposing, altKey, ctrlKey, metaKey, shiftKey } = event
      // While the reader writes Japanese or Chinese, these keys choose the characters.
      if (isComposing || altKey || ctrlKey || metaKey || shiftKey) return
      if (key === 'Enter') this.#keepSearch(this.#filter.value.trim())
      if (key !== 'ArrowUp' && key !== 'ArrowDown') return
      event.preventDefault()
      void this.#showPastSearch(key === 'ArrowUp' ? -1 : 1)
    })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !this.element.isConnected || !this.#state.root) return
      this.#folders.clear()
      if (this.#answer) this.lookAgain()
      else void this.#draw()
    })
    this.#matchCase.type = 'button'
    this.#matchCase.className = 'match-case'
    this.#matchCase.textContent = 'Aa'
    describe(this.#matchCase, text('matchCase'))
    this.#matchCase.ariaPressed = String(this.#state.matchCase)
    // The reader may go on writing.
    this.#matchCase.addEventListener('mousedown', (event) => event.preventDefault())
    this.#matchCase.addEventListener('click', () => {
      this.#state.matchCase = !this.#state.matchCase
      this.#matchCase.ariaPressed = String(this.#state.matchCase)
      if (this.#answer) void this.#draw()
    })
    const field = document.createElement('div')
    field.className = 'tree-field'
    field.append(this.#filter, this.#matchCase)
    this.#status.setAttribute('role', 'status')
    this.element.append(this.#head, field, this.#status, this.#list)
    addEventListener('pagehide', () => {
      if (this.element.isConnected) this.#state.scroll = this.element.parentElement!.scrollTop
      // The next page would show its dot for a moment.
      if (document.documentElement.matches('[data-read]:not([data-changes])'))
        this.#state.changed = this.#state.changed?.filter(([href]) => href !== this.#current)
      writeState(this.#state)
    })
  }

  /**
   * The filter stays while the reader opens one of its documents after the other. It has done its
   * work when the tab goes on to a document that it would hide.
   */
  #isElsewhere(): boolean {
    const { root, filter, matchCase } = this.#state
    const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
    if (navigation!.type !== 'navigate' || this.#state.goal === this.#current) return false
    return (
      !root ||
      !this.#current.startsWith(root) ||
      wordsNotIn(this.#current, root, wordsOf(filter), matchCase).length > 0
    )
  }

  #filterChanged(): void {
    this.#state.filter = this.#filter.value
    // Before the top is known, the filter waits for it.
    if (this.#state.root) void this.#draw()
    if (this.#filter.value.trim()) return
    this.reach(null)
    this.#port?.disconnect()
    this.#port = undefined
  }

  /** Reads what was searched for, before the reader asks for it, and adds what is in the field. */
  #keepSearch(searched?: string, isDraft = false): void {
    clearTimeout(this.#settling)
    const past = this.top()
      .then((top) => request('searched', { top, text: searched, isDraft }))
      .then((past) => past ?? [])
    this.#past = past
    // As in VS Code, the empty field says how to get to the earlier searches while it has the focus.
    void past.then(({ length }) => {
      if (this.#past !== past || !this.#filter.matches(':focus')) return
      this.#filter.placeholder = text(length > 0 ? 'treeFilterPast' : 'treeFilter')
    })
  }

  #settle(): void {
    clearTimeout(this.#settling)
    const keep = () => this.#keepSearch(this.#filter.value.trim(), true)
    this.#settling = window.setTimeout(keep, SETTLED)
  }

  /** Goes back and forth in what was searched for, and in the end to what the reader has written. */
  async #showPastSearch(step: -1 | 1): Promise<void> {
    const past = await this.#past
    const at = past.indexOf(this.#filter.value.trim())
    if (at < 0 && step > 0) return
    if (at < 0) this.#draft = this.#filter.value
    const next = (at < 0 ? past.length : at) + step
    const text = next < past.length ? past[next] : this.#draft
    if (text === undefined) return
    clearTimeout(this.#settling)
    this.#filter.value = text
    this.#filterChanged()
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

  /** Where everything looks the same in this tab: in the tree, or in the folder without one. */
  get place(): string {
    if (isInTree(this.#current, this.#state)) return this.#state.root!
    return new URL(this.#current.startsWith('file:') ? './' : '/', this.#current).href
  }

  /** The top of the tree that has the document in it, whatever the reader looks at just now. */
  async top(): Promise<string> {
    if (isInTree(this.#current, this.#state)) return this.#state.root!
    return (this.#project ??= findRoot(this.#current, (url) => request('folder', { url })))
  }

  /** Draws at once what the page before has left, and then reads the folders again. */
  async show(): Promise<void> {
    const { lists, drawn } = this.#state
    if (isInTree(this.#current, this.#state)) {
      try {
        this.#restore(lists ?? [], drawn)
      } catch {
        // Something else wrote there. The tree is read below in any case.
      }
      this.#goToCurrent()
    }
    const hasCurrent = this.#list.querySelector('[aria-current]') !== null
    this.#folders.clear()
    const root = this.#isShown ? this.#state.root! : await this.top()
    this.#isShown = true
    if (root !== this.#state.root) {
      this.#state.root = root
      this.#state.scroll = 0
    }
    await this.#draw(true)
    if (!hasCurrent) this.#goToCurrent()
  }

  /** The page of a local file may have written this, so it can only name files in the tree. */
  #restore(lists: [string, FolderList][], drawn: string | undefined): void {
    const root = this.#state.root!
    const isInside = ({ href }: { href: string }) =>
      href.startsWith(root) && new URL(href).href === href
    this.#drawHead(root)
    const words = wordsOf(this.#filter.value)
    if (words.length > 0) {
      const [place, query, found] = JSON.parse(drawn ?? '[]') as [string?, string?, Found[]?]
      if (place !== root || query !== this.#asked(words) || !found?.every(isInside)) return
      this.#drawn = drawn!
      this.#list.replaceChildren(this.#buildFound(root, words, found))
      return
    }
    const known = new Map(lists)
    const isSafe = lists.every(([, { folders, documents, others }]) =>
      [...folders, ...documents, ...others].every(isInside),
    )
    if (!isSafe || !known.has(root)) return
    for (const [folder, list] of known) this.#known.set(folder, list)
    // The text must not wait for rows that are out of sight. They follow with the real ones.
    const rows = { left: (this.#state.scroll + innerHeight) / LEAST_ROW }
    this.#list.replaceChildren(this.#buildFolder(root, known, rows))
  }

  /** What the reader looks for, to tell one search from another. */
  #asked(words: string[]): string {
    return JSON.stringify([words, this.#state.matchCase])
  }

  #goToCurrent(): void {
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
      list = request('folder', { url: folder }).then((html) => {
        // A busy computer may not answer in time. What was there stays until it is read again.
        if (html === null) return this.#known.get(folder) ?? null
        this.#known.delete(folder)
        // Chrome may also show a folder that it cannot read as an empty one.
        if (!html.includes('<script>addRow(')) return null
        const content = arrangeFolder(parseFolder(html, folder))
        this.#known.set(folder, content)
        return content
      })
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
    const start = performance.now()
    const lists = await this.#readOpen(root)
    if (turn !== this.#turn) return
    this.#status.textContent = ''
    this.#show(root, lists)
    this.#state.lists = [...lists].filter((one): one is [string, FolderList] => one[1] !== null)
    delete this.#state.drawn
    writeState(this.#state)
    void this.#findChanged(turn, start)
  }

  #show(root: string, lists: Map<string, FolderList | null>): void {
    const list = this.#buildFolder(root, lists)
    // Drawing the same again would only disturb the reader.
    if (!this.#list.firstElementChild?.isEqualNode(list)) this.#replace(list)
  }

  /** Marks what has changed, also in the folders that are not open. */
  async #findChanged(turn: number, start: number): Promise<void> {
    const root = this.#state.root!
    const changed = (await request('changed', { root })) ?? []
    if (turn !== this.#turn) return
    // Waiting for a folder that did not answer is no work to rest from.
    this.#rest(this.#known.has(root) ? start : performance.now())
    this.#state.changed = changed
    this.#changed = byAddress(changed)
    this.#changedFolders = foldersAround(this.#changed.keys())
    this.#readAll.hidden = changed.length === 0
    // The reader may have opened a folder in the meantime.
    this.#show(root, await this.#readOpen(root))
    writeState(this.#state)
  }

  /** The reader does not need to open each of them to say that they know it. */
  async #takeForRead(): Promise<void> {
    await request('readAll', { root: this.#state.root! })
    this.haveRead()
  }

  /** Leaves the reader where they are when they go through the tree with the keyboard. */
  #replace(list: HTMLElement): void {
    const nameRow = (element: Element | null) =>
      element instanceof HTMLAnchorElement
        ? element.href
        : element?.matches('summary') && element.parentElement!.dataset.folder
    const { activeElement } = document
    const row = this.#list.contains(activeElement) && nameRow(activeElement)
    this.#list.replaceChildren(list)
    if (!row) return
    const rows = [...list.querySelectorAll<HTMLElement>('a, summary')]
    rows.find((element) => nameRow(element) === row)?.focus({ preventScroll: true })
  }

  #isOpen(folder: string): boolean {
    const isOnTheWay = this.#current.startsWith(folder) && !this.#closed.has(folder)
    return isOnTheWay || this.#state.open.includes(folder)
  }

  /** Reads a folder and the open ones in it. */
  async #readOpen(
    folder: string,
    lists = new Map<string, FolderList | null>(),
  ): Promise<Map<string, FolderList | null>> {
    const list = await this.#read(folder)
    lists.set(folder, list)
    const open = (list?.folders ?? []).filter(({ href }) => this.#isOpen(href))
    await Promise.all(open.map(({ href }) => this.#readOpen(href, lists)))
    return lists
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
    this.#readAll.hidden = this.#changed.size === 0
    this.#head.replaceChildren(up, name, this.#readAll)
  }

  #startAt(folder: string): void {
    this.#state.root = folder
    writeState(this.#state)
    void this.#draw()
    this.element.parentElement?.scrollTo(0, 0)
  }

  /** Chrome tells that a folder has changed a moment after it was pressed, which may be too late. */
  #followPress(summary: HTMLElement): void {
    summary.addEventListener('click', () => {
      const { open, dataset } = summary.parentElement as HTMLDetailsElement
      this.#remember(dataset.folder!, !open)
      // The next page may ask before this one has left.
      writeState(this.#state)
    })
  }

  #remember(folder: string, open: boolean): void {
    if (open) this.#closed.delete(folder)
    else this.#closed.add(folder)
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

  #buildFolder(
    folder: string,
    lists: Map<string, FolderList | null>,
    rows = { left: Infinity },
  ): HTMLElement {
    const content = lists.get(folder)
    const { folders = [], documents = [], others = [] } = content ?? {}
    if (folders.length + documents.length + others.length === 0) {
      const empty = document.createElement('p')
      empty.textContent = text(content ? 'treeEmpty' : 'treeUnreadable')
      return empty
    }
    const list = document.createElement('ul')
    list.className = 'files'
    for (const { name, href } of folders) {
      if (rows.left-- <= 0) return list
      const isOpen = this.#isOpen(href) && lists.has(href)
      list.append(this.#buildRow(name, href, isOpen ? this.#buildFolder(href, lists, rows) : null))
    }
    for (const { name, href } of documents) {
      if (rows.left-- <= 0) return list
      list.append(this.#buildDocument(name, href))
    }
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
    // Shown while the folder is closed.
    if (this.#changedFolders.has(href)) summary.dataset.changed = ''
    this.#followPress(summary)
    details.append(summary)
    if (content) details.append(content)
    details.open = content !== null
    // Also on the way to the document, so that the next one finds it open.
    if (details.open) this.#remember(href, true)
    let wasOpen = details.open
    details.addEventListener('toggle', async () => {
      const { open } = details
      const isChange = open !== wasOpen
      wasOpen = open
      // The tree was drawn anew while the reader pressed this folder.
      if (isChange && !details.isConnected) return void this.#draw()
      if (open && details.childElementCount === 1) {
        const built = this.#buildFolder(href, await this.#readOpen(href))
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
    this.#followPress(summary)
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
    details.open = ((isAll || isShown) && !this.#closed.has(key)) || this.#state.open.includes(key)
    if (details.open) {
      this.#remember(key, true)
      fill()
    }
    details.addEventListener('toggle', () => {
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
    const changed = this.#changed.get(href)
    if (changed) {
      const [, time, isNew] = changed
      link.dataset.changed = ''
      link.title += `${isNew ? `\n${text('newFile')}` : ''}\n${text('changedAt', nameTime(time))}`
    }
    if (href === this.#current) {
      link.dataset.open = ''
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

  #rest(start: number): void {
    const pause = Math.max(PAUSE, (performance.now() - start) * REST)
    clearTimeout(this.#timer)
    this.#timer = window.setTimeout(() => this.lookAgain(), pause)
  }

  /** Follows the files while they are shown, without a word when nothing has changed. */
  lookAgain(): void {
    clearTimeout(this.#timer)
    // The next time the reader sees the tree, it looks again anyway.
    if (document.hidden || !this.element.checkVisibility()) return
    const words = wordsOf(this.#filter.value)
    if (words.length === 0) {
      this.#folders.clear()
      return void this.#draw()
    }
    void this.#find({ id: ++this.#turn, root: this.#state.root!, words, again: true }, true)
  }

  /** Asks the background, and shows what it has found so far. Resolves with the first answer. */
  #find(query: Query, isQuiet = false): Promise<void> {
    const start = performance.now()
    const asked = this.#asked(query.words)
    return new Promise((resolve) => {
      this.#answer = ({ id, found, total, isPart, done }) => {
        if (id !== this.#turn) return
        if (done) this.#rest(start)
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
        const drawing = JSON.stringify([query.root, asked, found])
        if (drawing !== this.#drawn) {
          this.#drawn = drawing
          const list = found.length > 0 && this.#buildFound(query.root, query.words, found)
          this.#list.replaceChildren(...(list ? [list] : []))
          this.#state.drawn = drawing
          writeState(this.#state)
        }
        resolve()
      }
      try {
        this.#port ??= this.#connect()
        this.#port.postMessage({ ...query, matchCase: this.#state.matchCase })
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
      this.#timer = window.setTimeout(() => this.lookAgain(), PAUSE)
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
      const one = byAddress.get(href)!
      const row = this.#buildDocument(name, href)
      this.#lead(row.querySelector('a')!, { href, words })
      if (one.hits.length > 0)
        row.append(buildHits(one, words, (link, goal) => this.#lead(link, goal)))
      list.append(row)
    }
    return list
  }

  /** Lets a link go to what was found in its document. */
  #lead(link: HTMLAnchorElement, place: Goal): void {
    const goal = { ...place, matchCase: this.#state.matchCase }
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

const byAddress = (changed: Changed[] = []) => new Map(changed.map((one) => [one[0], one]))

const foldersAround = (documents: Iterable<string>) =>
  new Set([...documents].flatMap((document) => placesOf(document).slice(1)))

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

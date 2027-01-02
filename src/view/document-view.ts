import { type FrontMatter, splitFrontMatter } from '../render/frontmatter'
import { features } from '../features'
import { renderMarkdown } from '../render/markdown'
import { sanitize } from '../render/sanitize'
import { ALERT_KINDS, type AlertTitles } from '../render/syntax/alert'
import { keepTabLook, readTabLook } from '../folder/tree-state'
import { LEAVE, LEFT } from '../handover'
import { layoutOf, saveForAll } from '../layout'
import { request } from '../messages'
import { saveSettings, type Settings } from '../settings'
import { recallTab } from '../tab-memory'
import { type Block, BlockList, prepareBlocks, toBlock, type Update } from './blocks'
import { Changes } from './changes'
import type { Mode } from './compare-view'
import { buildCrumbs } from './crumbs'
import { showFrame } from './curtain'
import { decode } from './decode'
import { Enhancer, nextFrame } from './enhancer'
import { buildFrontMatter } from './front-matter'
import { applyCss, applyLook } from './look'
import { FilePane, nameOf } from './file-pane'
import { FoundText } from './found-text'
import type { Goal } from './goal'
import { isPressed } from './keys'
import { LookPanel } from './look-panel'
import { showNotice } from './notice'
import { Pictures } from './pictures'
import { hasPlace, returnToPlace, scrollUntilThere } from './place'
import { savePage } from './save'
import { readSaved, type Saved, watchSaved } from './saved'
import { createGrip } from './sidebar/grip'
import { Sidebar } from './sidebar/sidebar'
import { Slugger } from './slug'
import { SourceView } from './source-view'
import { Toolbar } from './toolbar'

const root = document.documentElement
/** Narrower than this, the sidebar covers the text, so it opens only when asked for. */
const wide = matchMedia('(min-width: 56rem)')

/** With more blocks than this, the ones off the screen are laid out only when they come near. */
const LONG = 300

export class DocumentView {
  readonly article = document.createElement('article')
  readonly #source = new SourceView()
  readonly #file = new FilePane()
  #crumbs = buildCrumbs(location.href)
  /** Where the reader was in the document when another file took its place. */
  #top = 0
  readonly #blocks = new BlockList(this.article)
  readonly #pictures = new Pictures(this.article, (found) => this.#changes.showPictures(found))
  readonly #sidebar: Sidebar
  readonly #found = new FoundText(this.article)
  readonly #enhancer = new Enhancer(this.article, (blocks) => this.#found.mark(blocks))
  #text = ''
  #turn = 0
  /** Resolves when all of the document is on the page, not only its beginning. */
  #opened: Promise<unknown> = Promise.resolve()
  #follows = 0
  /** The reader has not done anything on the page yet, so it may still show something else. */
  #isNew = true
  /** As chosen. The sidebar may still be closed, in a narrow window. */
  #settings: Settings
  readonly #grip: ReturnType<typeof createGrip>
  readonly #panel: LookPanel
  readonly #toolbar = new Toolbar([
    {
      icon: 'sidebar',
      label: 'sidebar',
      key: 'S',
      side: 'start',
      run: () => this.#openSidebar(),
    },
    {
      icon: 'previous',
      label: 'previousChange',
      key: 'P',
      side: 'changes',
      run: () => void this.#changes.go(-1),
    },
    {
      icon: 'next',
      label: 'nextChange',
      key: 'N',
      side: 'changes',
      run: () => void this.#changes.go(1),
    },
    {
      icon: 'check',
      label: 'markRead',
      key: 'R',
      side: 'changes',
      run: () => this.#finish(),
    },
    { icon: 'read', label: 'readText', key: 'V', side: 'view', run: () => this.#showText() },
    {
      icon: 'inline',
      label: 'compareInline',
      key: 'D',
      side: 'view',
      run: () => this.#chooseMode('inline'),
    },
    {
      icon: 'compare',
      label: 'compareSide',
      key: 'C',
      side: 'view',
      run: () => this.#chooseMode('side'),
    },
    { icon: 'source', label: 'source', key: 'U', side: 'view', run: () => this.#showSource() },
    { icon: 'save', label: 'save', key: 'H', side: 'end', run: () => this.#save() },
    { icon: 'look', label: 'look', key: 'L', side: 'end', run: () => this.#openLook() },
  ])
  readonly #changes = new Changes(
    this.article,
    this.#blocks,
    this.#toolbar.group('changes'),
    (progress, reading) => void request('keepReading', { progress, reading }),
    () => this.#compareAs(undefined),
    () => this.#sidebar.markOutline(),
  )

  constructor({ settings, css }: Saved) {
    this.#settings = settings
    applyLook(settings)
    if (css) applyCss(css)
    this.article.className = 'markblink'
    this.#panel = new LookPanel(
      settings,
      css,
      () => this.#openLook(),
      (width) => this.#grip.follow(width),
      () => this.#keepLook(),
      () => this.#saveLayout(),
      () => saveForAll(this.#settings),
    )
    this.#sidebar = new Sidebar(
      this.article,
      settings,
      (changes) => void saveSettings(changes),
      (goal) => (goal ? void this.reach(goal) : this.#found.clear()),
      (url) => this.#openFile(url),
      () => this.#finish(),
    )
    this.#sidebar.element.addEventListener('click', ({ target }) => {
      if (!(target instanceof HTMLAnchorElement && target.hash)) return
      // The heading must be there before Chrome goes to it.
      this.#showDocument()
      if (!wide.matches) this.#openSidebar(false)
    })
    this.#grip = createGrip(settings.sidebarWidth, (width) => this.#panel.setSidebarWidth(width))
    this.#sidebar.element.append(this.#grip.element)
    addEventListener('pagehide', () => this.#keepLook())
    addEventListener(LEAVE, () => {
      const detail = JSON.stringify(this.#changes.take() ?? null)
      dispatchEvent(new CustomEvent(LEFT, { detail }))
    })
    addEventListener('keydown', (event) => {
      // Elsewhere there is no folder to search, and Chrome may have a use for these keys.
      if (location.protocol !== 'file:' || !isPressed(event, 'F', 'search')) return
      event.preventDefault()
      this.#search()
    })
    for (const type of ['wheel', 'pointerdown', 'keydown'] as const)
      addEventListener(type, () => (this.#isNew = false), { once: true, passive: true })
    if (location.protocol === 'file:') this.#toolbar.group('changes').before(this.#crumbs)
    this.#toolbar.setPressed('look', false)
    this.#compareAs(undefined)
    this.#changes.view.element.addEventListener('click', ({ target }) => {
      const link = target instanceof Element && target.closest('a')
      // It leads to a place in the document.
      if (link && link.getAttribute('href')?.startsWith('#')) this.#compareAs(undefined)
    })
    this.#fitSidebar()
    wide.addEventListener('change', () => this.#fitSidebar())
  }

  /** Shows what is around the text. It is not in the body, which Chrome may still have to make. */
  frame(): void {
    if (!this.#toolbar.element.isConnected)
      root.prepend(this.#toolbar.element, this.#sidebar.element)
  }

  /**
   * Shows the text. The beginning of a long document is on the page when `started` is called, and
   * all of it when the promise resolves.
   */
  async open(text: string, started?: () => void): Promise<void> {
    await (this.#opened = this.#update(text, started))
  }

  /** Goes to what a search has found. */
  async reach(goal: Goal): Promise<void> {
    this.#isNew = false
    if (this.#file.url) this.#openFile(undefined)
    this.#compareAs(undefined)
    if (this.article.hidden) this.#showSource()
    if (!wide.matches) this.#openSidebar(false)
    const block = this.#found.show(goal, this.#text)
    if (!block) return
    for (const details of [block, ...block.querySelectorAll('details')]) {
      if (details instanceof HTMLDetailsElement) details.open = true
    }
    await scrollUntilThere(block, innerHeight / 3)
    // Colors for code put new letters on the page, so the word is found after that.
    await this.#enhancer.hurry(block)
    await scrollUntilThere(this.#found, innerHeight / 3)
  }

  /** Shows another file in the place of the document, or the document again. */
  #openFile(url: string | undefined): void {
    if (!wide.matches) this.#openSidebar(false)
    if (url === this.#file.url) return
    history.pushState(url ? { markblinkFile: url } : null, '')
    this.#showFile(url)
    scrollTo({ top: url ? 0 : this.#top, behavior: 'instant' })
  }

  /** Shows what the history says, now and whenever the reader goes back or forward. */
  followHistory(): void {
    if (shownFile()) this.#showFile(shownFile())
    addEventListener('popstate', () => {
      this.#showFile(shownFile())
      if (!shownFile()) void returnToPlace(this.article)
    })
  }

  /** The reader has read all that has changed. */
  #finish(): void {
    this.#compareAs(undefined)
    this.#changes.finish()
    this.#sidebar.lookAgain()
  }

  /** Shows the document, if something else is in its place. */
  #showDocument(): void {
    if (this.#file.url) this.#showFile(undefined)
    this.#compareAs(undefined)
  }

  /** Shows the old version with the new one, or only the document. */
  #compareAs(mode: Mode | undefined): void {
    const { view } = this.#changes
    const before = view.mode
    const spot = this.#changes.compareAs(mode)
    this.#markView()
    if (view.mode === before) return
    if (!before) this.#top = scrollY
    this.article.hidden = view.mode !== undefined
    this.#changes.update()
    if (spot) void scrollUntilThere(spot, innerHeight / 4)
  }

  #showFile(url: string | undefined): void {
    if (url === this.#file.url) return
    this.#compareAs(undefined)
    if (!this.article.hidden) this.#top = scrollY
    if (!this.#source.element.hidden) this.#showSource()
    if (url) void this.#file.show(url)
    else this.#file.hide()
    this.article.hidden = url !== undefined
    this.#changes.update()
    const crumbs = buildCrumbs(url ?? location.href)
    this.#crumbs.replaceWith(crumbs)
    this.#crumbs = crumbs
    this.#sidebar.setCurrent(url ?? location.href.split('#', 1)[0]!)
    this.#toolbar.setHidden('save', url !== undefined)
    this.#markView()
    document.title = url ? nameOf(url) : this.article.dataset.title!
  }

  /** Searches the folder for what the reader has selected, or lets them type. */
  #search(): void {
    const selected = getSelection()?.toString().trim().split('\n', 1)[0] ?? ''
    if (!root.hasAttribute('data-sidebar')) this.#openSidebar(true)
    this.#sidebar.search(selected.slice(0, 100))
  }

  /** Shows the text after the file has changed, and marks what is new in it. */
  async change(text: string, modified: string | null): Promise<void> {
    const update = await this.#update(text)
    if (update) this.#changes.show(modified)
  }

  /** Marks what is new since the document was last read, in this tab or in another. */
  async compare(): Promise<void> {
    const { kept, isNew } = (await request('recallReading', {})) ?? {}
    this.#changes.meet(isNew ?? false)
    if (kept) this.#changes.recall(...kept)
    else this.#changes.begin()
  }

  /** Tells that the page has looked at the file, and whether it was the same at the look before. */
  look(modified: string | null, isSame: boolean): void {
    this.#changes.date(modified)
    if (isSame) this.#changes.pause()
    this.#compareAsBefore()
    void this.#pictures.look().then(() => {
      // They may be all that has changed.
      this.#compareAsBefore()
      // Else, not all of them were looked at.
      if (document.hidden) return
      this.#changes.completePictures()
      this.#isNew = false
    })
  }

  /**
   * Shows the changes in a document that was just opened in the way that the reader chose last. Not
   * later, because nothing may take away the text that they are reading.
   */
  #compareAsBefore(): void {
    const { changesAs } = this.#settings
    if (!this.#isNew || this.article.hidden || hasPlace()) return
    if (changesAs === 'inline' || changesAs === 'side') this.#compareAs(changesAs)
  }

  /** Shows both versions, or the document again when the button is pressed once more. */
  #chooseMode(mode: Mode): void {
    const { view } = this.#changes
    const before = view.mode
    if (!this.#source.element.hidden && root.hasAttribute('data-changes')) this.#showSource()
    this.#compareAs(mode === before ? undefined : mode)
    if (view.mode !== before) void saveSettings({ changesAs: view.mode ?? 'text' })
  }

  /** Shows the document, or the page beside it, as it is meant to be read. */
  #showText(): void {
    const { mode } = this.#changes.view
    if (mode) this.#chooseMode(mode)
    else if (this.#isSource) this.#showSource()
  }

  get #isSource(): boolean {
    return this.#file.url ? this.#file.isText : !this.#source.element.hidden
  }

  /** Says in the header which ways there are to look at the file, and which one is chosen. */
  #markView(): void {
    const { url, isWritten } = this.#file
    const { mode } = this.#changes.view
    for (const [label, isChosen, isThere] of [
      ['readText', !mode && !this.#isSource, !url || isWritten],
      ['compareInline', mode === 'inline', !url],
      ['compareSide', mode === 'side', !url],
      ['source', this.#isSource, !url || isWritten],
    ] as const) {
      this.#toolbar.setPressed(label, isChosen)
      this.#toolbar.setHidden(label, !isThere)
    }
  }

  async #update(text: string, started?: () => void): Promise<Update | void> {
    const turn = ++this.#turn
    this.#text = text
    if (!this.#source.element.hidden) void this.#source.show(text)

    const { frontMatter, body } = splitFrontMatter(text)
    const linesBefore = frontMatter ? countLines(text) - countLines(body) : 0
    const slugger = new Slugger()
    const blocks = frontMatter ? [toBlock(buildFrontMatter(frontMatter))] : []
    // Shows what is ready, and gives the page time to appear and to react. Answers whether to go on.
    const pause = async (ready: Block[]): Promise<boolean> => {
      this.#show(ready, frontMatter, started !== undefined)
      const isAlone = !this.#toolbar.element.isConnected
      started?.()
      await nextFrame()
      // What is around the text comes now, and has to appear before the rest is worked on.
      if (isAlone) await nextFrame()
      // The file may have changed again in the meantime.
      return turn === this.#turn
    }
    let isFirst = true
    for (const { html, preview } of renderMarkdown(body, { alertTitles, rows: innerHeight / 20 })) {
      if (preview && !started) continue
      if (started && !isFirst && !(await pause(blocks))) return
      const part = prepareBlocks(sanitize(html), preview ? new Slugger() : slugger, linesBefore)
      if (started && isFirst) await doEarly(part)
      if (preview) {
        if (!(await pause([...blocks, ...part]))) return
        continue
      }
      blocks.push(...part)
      isFirst = false
    }
    const update = this.#show(blocks, frontMatter, started !== undefined)
    this.#sidebar.updateOutline()
    started?.()
    return update
  }

  #show(blocks: Block[], frontMatter: FrontMatter | null, atOnce: boolean): Update {
    this.article.classList.toggle('long', blocks.length > LONG)
    const update = this.#blocks.update(blocks)
    this.#describePage(frontMatter)
    if (!this.article.isConnected) {
      // The reader waits for the text, so what is around it comes with the next frame. Except when
      // the page goes to a place first, because the contents have to follow.
      if (atOnce) void nextFrame().then(() => this.frame())
      else this.frame()
      document.body.replaceChildren(
        this.#panel.element,
        this.article,
        this.#changes.view.element,
        this.#changes.note.element,
        this.#source.element,
        this.#file.element,
      )
    }
    this.#enhancer.add(elementsOf(update.added))
    return update
  }

  #describePage(frontMatter: FrontMatter | null): void {
    const { title, lang } = frontMatter?.data ?? {}
    const heading = this.article.querySelector('h1')?.textContent.trim()
    const name =
      (typeof title === 'string' && title.trim()) ||
      heading ||
      decode(location.pathname.split('/').pop() ?? '')
    // The list of recent files needs it also while the tab is named after another file.
    this.article.dataset.title = name
    if (!this.#file.url) document.title = name
    if (typeof lang === 'string') root.lang = lang
  }

  #openSidebar(open = !root.hasAttribute('data-sidebar'), save = wide.matches): void {
    root.toggleAttribute('data-sidebar', open)
    this.#toolbar.setPressed('sidebar', open)
    if (open) this.#sidebar.show()
    else this.#sidebar.hide()
    if (!save) return
    this.#settings.sidebar = open
    this.#keepLook()
    this.#saveLayout()
    this.#panel.layoutChanged()
  }

  /** Also at once when it changes, because the next page may ask before this one has left. */
  #keepLook(): void {
    this.#settings = { ...this.#settings, ...this.#panel.look }
    keepTabLook({ place: this.#sidebar.place, time: Date.now(), settings: this.#settings })
  }

  #saveLayout(): void {
    void request('layout', { layout: layoutOf(this.#settings) })
  }

  /** The sidebar is open when the reader wants it and the window is wide enough for it. */
  #fitSidebar(): void {
    this.#openSidebar(wide.matches && this.#settings.sidebar, false)
  }

  /** Follows a change that was saved, here or in another tab. */
  async follow(): Promise<void> {
    const follow = ++this.#follows
    const { settings, css } = await readSaved()
    // Another change came in the meantime, and knows better.
    if (follow !== this.#follows) return
    // The sidebar of an open tab changes only in that tab, also where the tab remembers nothing.
    this.#settings = { ...settings, sidebar: this.#settings.sidebar }
    this.#panel.follow({ ...settings, sidebarWidth: this.#panel.look.sidebarWidth })
    this.#panel.followCss(css)
    this.#keepLook()
  }

  #openLook(): void {
    this.#toolbar.setPressed('look', this.#panel.toggle())
  }

  async #save(): Promise<void> {
    if (this.#file.url) return
    await this.#opened
    await this.#enhancer.finish()
    if (!(await savePage(this.article))) showNotice('saveFailed')
  }

  #showSource(): void {
    if (this.#file.url) {
      if (!this.#file.isWritten) return
      void this.#file.show(this.#file.url, !this.#file.isText)
      this.#markView()
      return
    }
    this.#compareAs(undefined)
    const show = this.#source.element.hidden !== false
    if (show) this.#top = scrollY
    if (show) void this.#source.show(this.#text)
    else this.#source.hide()
    this.article.hidden = show
    this.#changes.update()
    this.#markView()
  }
}

/** The file that this entry of the history shows in the place of the document. */
export const shownFile = () => (history.state as { markblinkFile?: string } | null)?.markblinkFile

export async function createView(): Promise<DocumentView> {
  // Watch before reading, or a change made in between would be missed.
  let missed = false
  let follow = () => {
    missed = true
  }
  watchSaved(() => follow())
  await recallTab()
  // The sidebar of the page before is there from the first frame on, so that it does not flicker.
  const settings = wide.matches ? readTabLook(location.href)?.settings : undefined
  const view = new DocumentView(settings?.sidebar ? { settings, css: '' } : await readSaved())
  if (settings?.sidebar) {
    view.frame()
    showFrame()
    await view.follow()
  }
  follow = () => void view.follow()
  if (missed) follow()
  return view
}

const countLines = (text: string) => text.split(/\r\n?|\n/).length

const elementsOf = (blocks: Block[]) =>
  blocks.map(({ node }) => node).filter((node) => node instanceof Element)

async function doEarly(blocks: Block[]): Promise<void> {
  const elements = elementsOf(blocks)
  for (const { early } of features) await early?.(elements)
}

const alertTitles = Object.fromEntries(
  ALERT_KINDS.map((kind) => [kind, chrome.i18n.getMessage(`alert_${kind}`)]),
) as AlertTitles

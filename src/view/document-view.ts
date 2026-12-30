import { type FrontMatter, splitFrontMatter } from '../render/frontmatter'
import { features } from '../features'
import { renderMarkdown } from '../render/markdown'
import { sanitize } from '../render/sanitize'
import { ALERT_KINDS, type AlertTitles } from '../render/syntax/alert'
import { saveSettings } from '../settings'
import { type Block, BlockList, prepareBlocks, toBlock, type Update } from './blocks'
import { Changes } from './changes'
import { buildCrumbs } from './crumbs'
import { decode } from './decode'
import { Enhancer, nextFrame } from './enhancer'
import { buildFrontMatter } from './front-matter'
import { applyCss, applyLook } from './look'
import { FoundText } from './found-text'
import type { Goal } from './goal'
import { LayoutKeeper } from './layout-keeper'
import { LookPanel } from './look-panel'
import { showNotice } from './notice'
import { scrollUntilThere } from './place'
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
  readonly #blocks = new BlockList(this.article)
  readonly #changes = new Changes(this.article)
  readonly #sidebar: Sidebar
  readonly #found = new FoundText(this.article)
  readonly #enhancer = new Enhancer(this.article, (blocks) => this.#found.mark(blocks))
  #text = ''
  #turn = 0
  #follows = 0
  readonly #layout: LayoutKeeper
  readonly #grip: ReturnType<typeof createGrip>
  readonly #panel: LookPanel
  readonly #toolbar = new Toolbar(
    [
      {
        icon: 'sidebar',
        label: 'sidebar',
        key: 'S',
        side: 'start',
        run: () => this.#openSidebar(),
      },
      { icon: 'look', label: 'look', key: 'L', side: 'end', run: () => this.#openLook() },
      { icon: 'source', label: 'source', key: 'U', side: 'end', run: () => this.#showSource() },
      { icon: 'save', label: 'save', key: 'H', side: 'end', run: () => this.#save() },
    ],
    [{ key: 'F', run: () => this.#search() }],
  )

  constructor({ settings, css, found }: Saved) {
    const look = { ...settings, ...found.layout }
    this.#layout = new LayoutKeeper(found, () => this.follow())
    applyLook(look)
    if (css) applyCss(css)
    this.article.className = 'markblink'
    this.#panel = new LookPanel(look, css, this.#layout, () => this.#openLook())
    this.#sidebar = new Sidebar(
      this.article,
      settings.tab,
      (tab) => void saveSettings({ tab }),
      (goal) => (goal ? void this.reach(goal) : this.#found.clear()),
    )
    this.#sidebar.element.addEventListener('click', ({ target }) => {
      const inPage = target instanceof HTMLAnchorElement && target.hash
      if (inPage && !wide.matches) this.#openSidebar(false)
    })
    this.#grip = createGrip(
      settings.sidebarWidth,
      (sidebarWidth) => void saveSettings({ sidebarWidth }),
    )
    this.#sidebar.element.append(this.#grip.element)
    this.#toolbar.setPressed('look', false)
    this.#toolbar.setPressed('source', false)
    this.#fitSidebar()
    wide.addEventListener('change', () => this.#fitSidebar())
  }

  /**
   * Shows the text. The beginning of a long document is on the page when `started` is called, and
   * all of it when the promise resolves.
   */
  async open(text: string, started?: () => void): Promise<void> {
    await this.#update(text, started)
  }

  /** Goes to what a search has found. */
  async reach(goal: Goal): Promise<void> {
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

  /** Searches the folder for what the reader has selected, or lets them type. */
  #search(): void {
    if (location.protocol !== 'file:') return
    const selected = getSelection()?.toString().trim().split('\n', 1)[0] ?? ''
    if (!root.hasAttribute('data-sidebar')) this.#openSidebar(true)
    this.#sidebar.search(selected.slice(0, 100))
  }

  /** Shows the text after the file has changed, and marks what is new in it. */
  async change(text: string): Promise<void> {
    const update = await this.#update(text)
    if (update) this.#changes.show(update)
  }

  /** Tells that the file has not changed since the last look at it. */
  pause(): void {
    this.#changes.pause()
  }

  async #update(text: string, started?: () => void): Promise<Update | void> {
    const turn = ++this.#turn
    this.#text = text
    if (!this.#source.element.hidden) this.#source.show(text)

    const { frontMatter, body } = splitFrontMatter(text)
    const slugger = new Slugger()
    const blocks = frontMatter ? [toBlock(buildFrontMatter(frontMatter))] : []
    // Shows what is ready, and gives the page time to appear and to react. Answers whether to go on.
    const pause = async (ready: Block[]): Promise<boolean> => {
      this.#show(ready, frontMatter)
      started?.()
      await nextFrame()
      // The file may have changed again in the meantime.
      return turn === this.#turn
    }
    let isFirst = true
    for (const { html, preview } of renderMarkdown(body, { alertTitles })) {
      if (preview && !started) continue
      if (started && !isFirst && !(await pause(blocks))) return
      const part = prepareBlocks(sanitize(html), preview ? new Slugger() : slugger)
      if (started && isFirst) await doEarly(part)
      if (preview) {
        if (!(await pause([...blocks, ...part]))) return
        continue
      }
      blocks.push(...part)
      isFirst = false
    }
    const update = this.#show(blocks, frontMatter)
    this.#sidebar.updateOutline()
    started?.()
    return update
  }

  #show(blocks: Block[], frontMatter: FrontMatter | null): Update {
    this.article.classList.toggle('long', blocks.length > LONG)
    const update = this.#blocks.update(blocks)
    this.#describePage(frontMatter)
    if (!this.article.isConnected) {
      document.body.replaceChildren(
        this.#toolbar.element,
        this.#panel.element,
        this.#sidebar.element,
        ...(location.protocol === 'file:' ? [buildCrumbs(location.href)] : []),
        this.article,
        this.#changes.button,
        this.#source.element,
      )
    }
    this.#enhancer.add(update.added)
    return update
  }

  #describePage(frontMatter: FrontMatter | null): void {
    const { title, lang } = frontMatter?.data ?? {}
    const heading = this.article.querySelector('h1')?.textContent.trim()
    document.title =
      (typeof title === 'string' && title.trim()) ||
      heading ||
      decode(location.pathname.split('/').pop() ?? '')
    if (typeof lang === 'string') root.lang = lang
  }

  #openSidebar(open = !root.hasAttribute('data-sidebar'), save = wide.matches): void {
    root.toggleAttribute('data-sidebar', open)
    this.#toolbar.setPressed('sidebar', open)
    if (open) this.#sidebar.show()
    if (!save) return
    this.#layout.change({ sidebar: open })
    this.#panel.layoutChanged()
  }

  /** The sidebar is open when this document has it open and the window is wide enough for it. */
  #fitSidebar(): void {
    this.#openSidebar(wide.matches && this.#layout.layout.sidebar, false)
  }

  /** Follows a change that was saved, here or in another tab. */
  async follow(): Promise<void> {
    const follow = ++this.#follows
    const { settings, css, found } = await readSaved()
    // Another change came in the meantime, and knows better.
    if (follow !== this.#follows) return
    const { sidebar } = this.#layout.layout
    this.#layout.follow(found)
    const { layout } = this.#layout
    this.#panel.follow({ ...settings, ...layout })
    this.#panel.followCss(css)
    this.#grip.follow(settings.sidebarWidth)
    if (layout.sidebar !== sidebar) this.#fitSidebar()
  }

  #openLook(): void {
    this.#toolbar.setPressed('look', this.#panel.toggle())
  }

  async #save(): Promise<void> {
    await this.#enhancer.finish()
    if (!(await savePage(this.article))) showNotice('saveFailed')
  }

  #showSource(): void {
    const show = this.#source.element.hidden !== false
    if (show) this.#source.show(this.#text)
    else this.#source.hide()
    this.article.hidden = show
    this.#toolbar.setPressed('source', show)
  }
}

export async function createView(): Promise<DocumentView> {
  // Watch before reading, or a change made in between would be missed.
  let missed = false
  let follow = () => {
    missed = true
  }
  watchSaved(() => follow())
  const view = new DocumentView(await readSaved())
  follow = () => void view.follow()
  if (missed) follow()
  return view
}

async function doEarly(blocks: Block[]): Promise<void> {
  const elements = blocks.map(({ node }) => node).filter((node) => node instanceof Element)
  for (const { early } of features) await early?.(elements)
}

const alertTitles = Object.fromEntries(
  ALERT_KINDS.map((kind) => [kind, chrome.i18n.getMessage(`alert_${kind}`)]),
) as AlertTitles

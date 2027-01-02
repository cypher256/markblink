import { FolderTree } from '../../folder/tree'
import { request } from '../../messages'
import { showRecent } from '../../recent/list'
import type { Settings, SidebarTab } from '../../settings'
import type { Goal } from '../goal'
import { buildOutsideLink } from '../outside-link'
import { Backlinks } from './backlinks'
import { Outline } from './outline'

/** Not `chrome.runtime.id`, which is another one when the extension is built from source. */
const STORE = navigator.userAgent.includes(' Edg/')
  ? 'https://microsoftedge.microsoft.com/addons/search/Markblink'
  : 'https://chromewebstore.google.com/detail/gedabfjogljejpplkeimpjnlmmdphkil'

/** This extension in the store of the browser. */
function buildStoreLink(): HTMLAnchorElement {
  const link = buildOutsideLink(STORE, 'Markblink')
  link.title = chrome.i18n.getMessage('openStore')
  return link
}

const isLocal = location.protocol === 'file:'
const TABS: SidebarTab[] = isLocal ? ['outline', 'folder', 'recent'] : ['outline', 'recent']

/** The contents of the document, the files next to it, and recent files, one at a time. */
export class Sidebar {
  readonly element = document.createElement('nav')
  readonly #panel = document.createElement('div')
  readonly #tree: FolderTree
  readonly #recent = document.createElement('div')
  readonly #outline: Outline
  readonly #backlinks: Backlinks
  readonly #buttons = new Map<SidebarTab, HTMLButtonElement>()
  #tab: SidebarTab

  constructor(
    private readonly article: HTMLElement,
    { tab, backlinks }: Settings,
    private readonly changed: (changes: Partial<Settings>) => void,
    /** Goes to a place in this document, or ends the search when there is none. */
    reach: (goal: Goal | null) => void,
    /** Shows a file that is not Markdown, or this document again. */
    openFile: (url: string | undefined) => void,
    /** Hears that the reader has read all documents in the tree. */
    haveRead: () => void,
  ) {
    this.#tree = new FolderTree(reach, openFile, haveRead)
    this.#outline = new Outline(article)
    this.#backlinks = new Backlinks(
      backlinks,
      () => this.top(),
      (backlinks) => changed({ backlinks }),
    )
    this.#tab = TABS.includes(tab) ? tab : 'outline'
    this.element.className = 'sidebar ui'
    this.element.id = 'markblink-sidebar'
    this.element.setAttribute('aria-label', chrome.i18n.getMessage('sidebar'))
    this.#panel.className = 'sidebar-panel'
    const tabs = document.createElement('div')
    tabs.className = 'sidebar-tabs'
    for (const name of TABS) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'text-button'
      button.textContent = chrome.i18n.getMessage(`tab_${name}`)
      button.addEventListener('click', () => this.#choose(name))
      this.#buttons.set(name, button)
      tabs.append(button)
    }
    const brand = document.createElement('div')
    brand.className = 'brand'
    brand.append(buildStoreLink())
    this.element.append(brand, tabs, this.#panel)
  }

  /** Searches the folder, or lets the reader type when there is nothing to search for yet. */
  search(text: string): void {
    if (text) this.#tree.search(text)
    if (this.#tab !== 'folder') this.#choose('folder')
    this.#tree.focus()
  }

  /** The folder at the top of the tree, also while the tree is not shown. */
  top(): Promise<string> {
    return this.#tree.top()
  }

  /** The reader has read the document, and the tree may still say something else. */
  lookAgain(): void {
    if (this.#tree.element.isConnected) this.#tree.lookAgain()
  }

  /** Where everything looks the same in this tab. */
  get place(): string {
    return this.#tree.place
  }

  /** Marks what is shown beside the tree. */
  setCurrent(url: string): void {
    this.#tree.setCurrent(url)
  }

  #choose(tab: SidebarTab): void {
    this.#tab = tab
    this.show()
    this.changed({ tab })
  }

  updateOutline(): void {
    this.#outline.update()
  }

  /** Call this when other passages are marked as changed. */
  markOutline(): void {
    this.#outline.markChanges()
  }

  /** Shows the chosen tab. Lists of files are read each time, because they change on their own. */
  show(): void {
    for (const [name, button] of this.#buttons) button.ariaPressed = String(name === this.#tab)
    const panels = {
      outline: [this.#outline.element, ...(isLocal ? [this.#backlinks.element] : [])],
      folder: [this.#tree.element],
      recent: [this.#recent],
    }
    this.#panel.replaceChildren(...panels[this.#tab])
    void this.#backlinks.look()
    if (this.#tab === 'folder') void this.#tree.show()
    if (this.#tab === 'recent')
      void showRecent(
        this.#recent,
        (url) => request('open', { url }),
        () => request('opened', { title: this.article.dataset.title! }),
      )
  }

  /** Nobody waits any longer for what is still being looked for. */
  hide(): void {
    void this.#backlinks.look()
  }
}

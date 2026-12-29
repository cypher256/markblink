import { FolderTree } from '../../folder/tree'
import { request } from '../../messages'
import { showRecent } from '../../recent/list'
import type { SidebarTab } from '../../settings'
import { Outline } from './outline'

const isLocal = location.protocol === 'file:'
const TABS: SidebarTab[] = isLocal ? ['outline', 'folder', 'recent'] : ['outline', 'recent']

/** The contents of the document, the files next to it, and recent files, one at a time. */
export class Sidebar {
  readonly element = document.createElement('nav')
  readonly #panel = document.createElement('div')
  readonly #tree = new FolderTree()
  readonly #recent = document.createElement('div')
  readonly #outline: Outline
  readonly #buttons = new Map<SidebarTab, HTMLButtonElement>()
  #tab: SidebarTab

  constructor(article: HTMLElement, tab: SidebarTab, chosen: (tab: SidebarTab) => void) {
    this.#outline = new Outline(article)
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
      button.addEventListener('click', () => {
        this.#tab = name
        this.show()
        chosen(name)
      })
      this.#buttons.set(name, button)
      tabs.append(button)
    }
    const brand = document.createElement('div')
    brand.className = 'brand'
    brand.textContent = 'Markblink'
    this.element.append(brand, tabs, this.#panel)
  }

  updateOutline(): void {
    this.#outline.update()
  }

  /** Shows the chosen tab. Lists of files are read each time, because they change on their own. */
  show(): void {
    for (const [name, button] of this.#buttons) button.ariaPressed = String(name === this.#tab)
    const panels = {
      outline: this.#outline.element,
      folder: this.#tree.element,
      recent: this.#recent,
    }
    this.#panel.replaceChildren(panels[this.#tab])
    if (this.#tab === 'folder') void this.#tree.show()
    if (this.#tab === 'recent')
      void showRecent(
        this.#recent,
        (url) => request('open', { url }),
        () => request('opened', { title: document.title }),
      )
  }
}

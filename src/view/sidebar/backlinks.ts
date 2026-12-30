import { buildHits, isForAnotherTab } from '../../folder/hits'
import { type Found, type Results, SEARCH } from '../../folder/search'
import { nameOf } from '../file-pane'
import { leaveGoal } from '../goal'
import { pathOf } from '../location'

/**
 * The documents of the project that link to this one. Finding them takes reading all of them, so
 * nothing happens before the reader opens the list.
 */
export class Backlinks {
  readonly element = document.createElement('details')
  readonly #status = document.createElement('p')
  readonly #list = document.createElement('ul')
  #port: chrome.runtime.Port | undefined
  #turn = 0
  #drawn = ''

  constructor(
    isOpen: boolean,
    private readonly top: () => Promise<string>,
    opened: (isOpen: boolean) => void,
  ) {
    this.element.className = 'backlinks'
    this.element.open = isOpen
    const summary = document.createElement('summary')
    summary.textContent = chrome.i18n.getMessage('backlinks')
    // Not `toggle`, which also comes when the list only starts open.
    summary.addEventListener('click', () => {
      opened(!this.element.open)
      setTimeout(() => this.look())
    })
    this.#status.setAttribute('role', 'status')
    this.#list.className = 'files'
    this.element.append(summary, this.#status, this.#list)
    document.addEventListener('visibilitychange', () => void this.look())
  }

  /** Looks for links while the reader can see the list, and stops when it is out of sight. */
  async look(): Promise<void> {
    if (!this.#isSeen()) {
      this.#port?.disconnect()
      this.#port = undefined
      return
    }
    const root = await this.top()
    if (!this.#isSeen()) return
    const target = location.href.split('#', 1)[0]!
    try {
      this.#port ??= this.#connect()
      this.#port.postMessage({ id: ++this.#turn, root, words: [], target, again: true })
    } catch {
      // The extension was updated or removed while the page was open.
    }
  }

  #isSeen(): boolean {
    const isInSidebar = this.element.parentElement && 'sidebar' in document.documentElement.dataset
    return Boolean(!document.hidden && this.element.open && isInSidebar)
  }

  #connect(): chrome.runtime.Port {
    const port = chrome.runtime.connect({ name: SEARCH })
    port.onMessage.addListener((results: Results) => this.#show(results))
    // Chrome ends the background now and then. The next look starts it again.
    port.onDisconnect.addListener(() => {
      this.#port = undefined
      this.#status.textContent = ''
    })
    return port
  }

  #show({ id, found, isPart, done }: Results): void {
    if (id !== this.#turn) return
    const state = !done ? 'treeSearching' : isPart ? 'treeLimit' : found.length ? '' : 'treeNothing'
    this.#status.textContent = state && chrome.i18n.getMessage(state)
    const drawing = JSON.stringify(found)
    // Drawing the same again would take the focus from a link.
    if (drawing === this.#drawn) return
    this.#drawn = drawing
    this.#list.replaceChildren(...found.map(build))
  }
}

function build(found: Found): HTMLElement {
  const link = document.createElement('a')
  link.href = found.href
  link.textContent = nameOf(found.href)
  link.title = pathOf(found.href)
  link.dir = 'auto'
  const hits = buildHits(found, [], (hit, goal) =>
    hit.addEventListener('click', (event) => {
      if (!isForAnotherTab(event)) leaveGoal(goal)
    }),
  )
  const row = document.createElement('li')
  row.append(link, hits)
  return row
}

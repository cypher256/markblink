import { readSettings, saveSettings } from '../settings'
import { decode } from '../view/decode'
import { pathOf } from '../view/location'
import { changeRecent, readRecent, type RecentFile } from './store'

const text = (name: string, value?: string) => chrome.i18n.getMessage(name, value)

/** The list of recent files, which redraws itself after each change. */
export async function showRecent(
  container: HTMLElement,
  open: (url: string) => unknown,
  /** Called when the reader turns the list on. */
  turnedOn: () => unknown = () => {},
): Promise<void> {
  const redraw = () => showRecent(container, open, turnedOn)
  const [files, { recent }] = await Promise.all([readRecent(), readSettings()])
  container.classList.add('recent')
  const list = document.createElement('ul')
  list.append(...files.map((file) => buildRow(file, open, redraw)))
  const empty = document.createElement('p')
  empty.textContent = text(recent ? 'recentEmpty' : 'recentOff')

  const footer = document.createElement('div')
  footer.className = 'recent-footer'
  const keep = document.createElement('label')
  const box = document.createElement('input')
  box.type = 'checkbox'
  box.checked = recent
  box.addEventListener('change', async () => {
    await saveSettings({ recent: box.checked })
    if (box.checked) await turnedOn()
    await redraw()
  })
  keep.append(box, text('recentKeep'))
  footer.append(keep)
  if (files.length > 0) {
    const clear = rowButton(text('recentClear'), text('recentClear'), async () => {
      await changeRecent(() => [])
      await redraw()
    })
    footer.append(clear)
  }
  container.replaceChildren(files.length > 0 ? list : empty, footer)
}

function buildRow(
  { url, title, pinned }: RecentFile,
  open: (url: string) => unknown,
  redraw: () => unknown,
): HTMLElement {
  const link = document.createElement('a')
  link.href = url
  link.title = url.startsWith('file:') ? pathOf(url) : decode(url)
  link.dir = 'auto'
  const name = document.createElement('strong')
  name.textContent = title
  const place = document.createElement('small')
  place.textContent = shortPlace(url)
  link.append(name, place)
  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    open(url)
  })

  const pin = rowButton(pinned ? '★' : '☆', text(pinned ? 'unpin' : 'pin', title), async () => {
    await changeRecent((files) =>
      files.map((file) => (file.url === url ? { ...file, pinned: !pinned } : file)),
    )
    await redraw()
  })
  const remove = rowButton('×', text('recentRemove', title), async () => {
    await changeRecent((files) => files.filter((file) => file.url !== url))
    await redraw()
  })
  const row = document.createElement('li')
  row.append(pin, link, remove)
  return row
}

function rowButton(label: string, name: string, action: () => unknown): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = label
  button.title = name
  button.setAttribute('aria-label', name)
  button.addEventListener('click', action)
  return button
}

/** The file and the folders around it, which is enough to tell files apart. */
function shortPlace(address: string): string {
  const { host, protocol } = new URL(address)
  if (protocol !== 'file:') return host
  const path = pathOf(address)
  const parts = path.split('/')
  return parts.length > 4 ? `…/${parts.slice(-3).join('/')}` : path
}

import './popup.css'
import { openViewer } from '../background/viewer'
import { hasFileAccess, openFileAccessSetting } from '../file-access'
import { showRecent } from '../recent/list'
import { rememberOpened } from '../recent/store'

type Label = 'fileAccessHelp' | 'fileAccessOpen' | 'show' | 'showOnSite' | 'nothingToShow'

const main = document.querySelector('main')!
const text = (label: Label) => chrome.i18n.getMessage(label)

function addText(label: Label): void {
  const p = document.createElement('p')
  p.textContent = text(label)
  main.append(p)
}

function addButton(label: Label, action: () => Promise<unknown>): void {
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = text(label)
  button.addEventListener('click', () => {
    action().then(
      (done) => done !== false && window.close(),
      (error: unknown) => {
        console.error(error)
        main.replaceChildren()
        addText('nothingToShow')
      },
    )
  })
  main.append(button)
}

/** Chrome shows plain text in a page with a single `pre`. Pages that are already HTML are left alone. */
async function isPlainText(tabId: number): Promise<boolean> {
  const func = () =>
    document.contentType !== 'text/html' && document.querySelector('body > pre') !== null
  const [frame] = await chrome.scripting
    .executeScript({ target: { tabId }, func })
    .catch(() => [undefined])
  return frame?.result === true
}

/** Starts the list of recent files with the document in the tab, if the viewer shows one. */
async function rememberShown(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (tab?.id === undefined || !tab.url || tab.incognito) return
  const func = () => document.querySelector<HTMLElement>('article.markblink')?.dataset.title
  const [frame] = await chrome.scripting
    .executeScript({ target: { tabId: tab.id }, func })
    .catch(() => [undefined])
  if (typeof frame?.result === 'string') await rememberOpened(tab.url, frame.result)
}

async function start(): Promise<void> {
  document.documentElement.lang = chrome.i18n.getUILanguage()

  if (!(await hasFileAccess())) {
    addText('fileAccessHelp')
    addButton('fileAccessOpen', openFileAccessSetting)
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const tabId = tab?.id
  if (tabId === undefined || !(await isPlainText(tabId))) {
    return
  }

  addButton('show', () => openViewer(tabId))
  if (/^https?:/.test(tab?.url ?? '')) {
    const origins = [`${new URL(tab!.url!).origin}/*`]
    addButton('showOnSite', async () => {
      // Start both at once. Chrome may close this popup when it asks about the site, and it only
      // asks right after a click.
      const shown = openViewer(tabId)
      const allowed = chrome.permissions.request({ origins })
      await shown
      return allowed
    })
  }
}

start().catch(console.error)
showRecent(
  document.querySelector('section')!,
  async (url) => {
    await chrome.tabs.create({ url })
    window.close()
  },
  rememberShown,
).catch(console.error)

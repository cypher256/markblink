import { MARKDOWN_EXTENSION } from '../detect/detect'
import { findRoot } from '../folder/root'
import { forgetOldLayouts, saveLayout } from '../layout'
import { LEAVE, LEFT } from '../handover'
import type { Progress, Reading, RequestMessage } from '../messages'
import { readRecent, rememberOpened } from '../recent/store'
import { readFile, readFolder, readModified, readPicture, readText } from '../source/file'
import { SEARCH } from '../folder/search'
import { createQueue } from './in-turn'
import { keepPicture, recallPicture } from './pictures'
import { keepSearch, readPastSearches } from './past-searches'
import { findChanged, forgetSeen, keepReading, readAll, recallReading, takeOver } from './readings'
import { answerSaved, isSaved, saveFile } from './save'
import { answerSearch } from './search'
import { findDocuments } from './named'
import { syncSites } from './sites'
import { readStyles } from './styles'
import { keepForTab, recallTab } from './tabs'
import { loadPartInto, openViewer, reloadFrame } from './viewer'
import { markMissingAccess, remindOnce, welcome } from './welcome'

const inTurn = createQueue()

/** The folder of the project that a local document is in, or the site of another page. */
const projectOf = async (url: string) =>
  url.startsWith('file:')
    ? findRoot(url, (folder) => readFolder(folder).catch(() => null))
    : new URL('/', url).href

async function answer(
  message: RequestMessage,
  { tab, url = '' }: chrome.runtime.MessageSender,
): Promise<unknown> {
  if (tab?.id === undefined) return null
  switch (message.request) {
    case 'view':
      await openViewer(tab.id)
      return true
    case 'load':
      await loadPartInto(tab.id, message.part)
      return true
    case 'read':
      return readFile(url, message.encoding)
    case 'modified':
      return readModified(url.startsWith('file:') ? (message.url ?? url) : url)
    case 'text':
      return url.startsWith('file:') ? readText(message.url) : null
    case 'again':
      return url.startsWith('file:') && reloadFrame(tab.id, message.url)
    case 'picture':
      return url.startsWith('file:') ? readPicture(message.url) : null
    case 'keepPicture':
      return url.startsWith('file:') ? keepPicture(message.url, !tab.incognito) : null
    case 'recallPicture':
      return url.startsWith('file:') ? recallPicture(message.code) : null
    case 'styles':
      return readStyles(message.parts)
    case 'folder':
      return url.startsWith('file:') ? readFolder(message.url) : null
    case 'script':
      return (await fetch(chrome.runtime.getURL(`${message.name}.js`))).text()
    case 'named':
      return url.startsWith('file:') ? findDocuments(url, message.names) : null
    case 'layout': {
      if (tab.incognito) return true
      // Looking for the project takes a moment, and what is chosen then is newer.
      const time = Date.now()
      await inTurn(async () => saveLayout(await projectOf(url), message.layout, time))
      return true
    }
    case 'searched':
      if (!tab.incognito && message.text)
        await keepSearch(message.text, message.top, message.isDraft)
      return tab.incognito ? [] : readPastSearches(message.top)
    case 'keep':
      if (!tab.incognito) await keepForTab(tab.id, message.key, message.text)
      return true
    case 'recall':
      return tab.incognito ? {} : recallTab(tab.id)
    case 'keepReading':
      if (!tab.incognito && url.startsWith('file:'))
        await keepReading(url, message.progress, message.reading)
      return true
    case 'recallReading':
      return tab.incognito || !url.startsWith('file:')
        ? { kept: null, isNew: false }
        : recallReading(url)
    case 'changed': {
      const isLocal = url.startsWith('file:') && message.root.startsWith('file:///')
      return tab.incognito || !isLocal ? [] : findChanged(message.root)
    }
    case 'readAll':
      if (!tab.incognito && url.startsWith('file:') && message.root.startsWith('file:///'))
        await readAll(message.root)
      return true
    case 'open':
      if (!(await readRecent()).some((file) => file.url === message.url)) return null
      await chrome.tabs.update(tab.id, { url: message.url })
      return true
    case 'opened':
      if (!tab.incognito) await rememberOpened(url, message.title)
      return true
    case 'save':
      await saveFile(message)
      return true
  }
}

chrome.runtime.onMessage.addListener((message: RequestMessage, sender, sendResponse) => {
  answer(message, sender).then(sendResponse, (error: unknown) => {
    // A file that is being saved cannot be read for a moment. The page asks again.
    if (message.request !== 'modified' && message.request !== 'read')
      console.error(message.request, error)
    sendResponse(null)
  })
  return true
})

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === SEARCH) answerSearch(port)
})

addEventListener('fetch', (event) => {
  const asked = event as Event & FetchEvent
  if (isSaved(asked.request.url)) asked.respondWith(answerSaved(asked.request.url))
})

// One at a time: adding and removing sites in quick succession must not overlap.
let syncing = Promise.resolve()
const sync = () => {
  syncing = syncing.then(syncSites).catch(console.error)
}

chrome.runtime.onInstalled.addListener(({ reason }) => {
  sync()
  welcome(reason).catch(console.error)
  if (reason === 'update') reopenDocuments().catch(console.error)
})
/**
 * An update cuts open pages off from the extension: they no longer follow their file, and changes to
 * the look are lost. Only this new version knows when it is ready to show them again. Chrome has also
 * dropped what the reader had read, which only the pages still know.
 */
async function reopenDocuments(): Promise<void> {
  const tabs = await chrome.tabs.query({ url: 'file:///*' })
  const documents = tabs.filter(
    ({ url, discarded }) => !discarded && MARKDOWN_EXTENSION.test(new URL(url!).pathname),
  )
  await Promise.all(
    documents.map(async ({ id, url, incognito, frozen }) => {
      // A frozen one would answer only when the reader comes back to it.
      if (!incognito && !frozen) await takeReading(id!, url!).catch(console.error)
      await chrome.tabs.reload(id!)
    }),
  )
}

async function takeReading(tabId: number, url: string): Promise<void> {
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId },
    injectImmediately: true,
    args: [LEAVE, LEFT],
    func: (leave, left) => {
      let answer = 'null'
      addEventListener(left, (event) => (answer = (event as CustomEvent<string>).detail), {
        once: true,
      })
      dispatchEvent(new CustomEvent(leave))
      return answer
    },
  })
  const taken = JSON.parse(frame?.result ?? 'null') as [Progress, Reading] | null
  if (taken) await takeOver(url, ...taken)
}

chrome.runtime.onStartup.addListener(() => {
  sync()
  forgetSeen().catch(console.error)
  remindOnce().catch(console.error)
  forgetOldLayouts().catch(console.error)
})
chrome.permissions.onAdded.addListener(sync)
chrome.permissions.onRemoved.addListener(sync)

// Chrome forgets the mark when it closes or reloads the extension, so it is set at every start.
markMissingAccess().catch(console.error)

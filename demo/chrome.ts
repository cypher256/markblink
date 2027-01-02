// Takes the place of Chrome's functions for extensions, so that the viewer runs in a web page.
import en from '../static/_locales/en/messages.json'
import ja from '../static/_locales/ja/messages.json'
import { version } from '../static/manifest.json'
import type { RequestMessage } from '../src/messages'
import { language, script } from './script'

interface Message {
  message: string
  placeholders?: Record<string, { content: string }>
}

const messages = { en, ja }[language] as Record<string, Message>

function getMessage(name: string, values: string | string[] = []): string {
  if (name === '@@ui_locale') return language
  const { message = '', placeholders = {} } = messages[name] ?? {}
  const given = [values].flat()
  return message.replace(/\$(\w+)\$/g, (_, key: string) =>
    (placeholders[key.toLowerCase()]?.content ?? '').replace(
      /\$(\d)/g,
      (_, i: string) => given[Number(i) - 1] ?? '',
    ),
  )
}

/** The one file that there is. */
const file = { text: script.document, time: new Date() }

/** The AI, in the page around this one, saves the document. */
addEventListener('message', ({ data, origin, source }) => {
  if (origin !== window.origin || source !== parent || typeof data?.save !== 'string') return
  file.text = data.save
  file.time = new Date()
})

const loaded = new Map<string, Promise<true>>()

function load(part: string): Promise<true> {
  const loading =
    loaded.get(part) ??
    new Promise((resolve, reject) => {
      const element = document.createElement('script')
      element.src = `${part}.js`
      element.onload = () => resolve(true)
      element.onerror = reject
      document.head.append(element)
    })
  loaded.set(part, loading)
  return loading
}

/** Answers as the background of the extension does. There is no answer to what needs a real folder. */
async function answer(message: RequestMessage): Promise<unknown> {
  switch (message.request) {
    case 'read':
      return file.text
    case 'modified':
      return file.time.toUTCString()
    case 'load':
      return load(message.part)
    default:
      return null
  }
}

/** Remembers nothing, so each visit starts in the same way. */
const storage = {
  get: async (defaults: unknown) =>
    defaults && typeof defaults === 'object' && !Array.isArray(defaults) ? defaults : {},
  set: async () => {},
  remove: async () => {},
}
const events = { addListener() {} }

Object.assign(globalThis, {
  /** What the viewer takes for the address of the page. */
  demoLocation: {
    ...Object.fromEntries(
      (['href', 'pathname', 'protocol', 'hash', 'search'] as const).map((name) => [
        name,
        new URL(`file:///Users/you/Projects/shop/${script.file}`)[name],
      ]),
    ),
  },
  chrome: {
    i18n: { getMessage, getUILanguage: () => language },
    runtime: {
      id: 'demo',
      getManifest: () => ({ version }),
      sendMessage: answer,
      connect: () => ({
        postMessage() {},
        disconnect() {},
        onMessage: events,
        onDisconnect: events,
      }),
    },
    // The text has more room without the sidebar. The reader can still open it.
    storage: {
      sync: { ...storage, get: async (defaults: object) => ({ ...defaults, sidebar: false }) },
      local: storage,
      session: storage,
      onChanged: events,
    },
  },
})

document.querySelector('pre')!.textContent = file.text

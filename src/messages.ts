import type { PartName } from './parts'

/**
 * How far a document was read. It holds no text, only a code for each passage: a paragraph, an item
 * of a list, or a row of a table.
 */
export interface Reading {
  /** What the reader knows. */
  known: string[]
  /** What has changed since then and was on the screen. */
  seen: string[]
  /** There was no other change. */
  isDone: boolean
  /** When there was last nothing left to see. */
  time: number
}

/**
 * What a page can ask the background for. Each request acts for the page that sends it, and is
 * answered with `null` when it fails.
 */
export interface Requests {
  /** Load the viewer into the page. */
  view: { input: {}; output: true }
  /** Load an optional part of the viewer into the page. */
  load: { input: { part: PartName }; output: true }
  /** Read the local file shown in the page. `encoding` is used when it is not UTF-8. */
  read: { input: { encoding: string }; output: string }
  /** When a local file was last changed: the one shown in the page, or another. */
  modified: { input: { url?: string }; output: string }
  /** Read a local file that is not Markdown, if it is text. */
  text: { input: { url: string }; output: string }
  /** Load a web page in the frame beside the tree again. `false` when it needs a new frame. */
  again: { input: { url: string }; output: boolean }
  /** Read a local picture used in the page, as a `data:` address. */
  picture: { input: { url: string }; output: string }
  /** The style sheets of the viewer, with their fonts inside, for a file that works alone. */
  styles: { input: { parts: PartName[] }; output: string }
  /** What Chrome shows for a local folder. Only a local file may ask. */
  folder: { input: { url: string }; output: string }
  /** Keep the width of the sidebar for the project of the page, which may be closing. */
  sidebarWidth: { input: { width: number }; output: true }
  /**
   * What was searched for in a folder, the newest last, after adding a new text to it. A draft gives
   * way to what the reader writes on.
   */
  searched: { input: { top: string; text?: string; isDraft: boolean }; output: string[] }
  /** Keep a copy of what the tab remembers, or drop it. */
  keep: { input: { key: string; text: string | null }; output: true }
  /** What the tab remembered. */
  recall: { input: object; output: Record<string, string> }
  /** Keep how far the local file in the page was read. */
  keepReading: { input: { reading: Reading }; output: true }
  /** How far the local file in the page was read, in any tab. */
  recallReading: { input: {}; output: Reading | null }
  /** The documents below a folder that have changed since they were read, and when they did. */
  changed: { input: { root: string }; output: [href: string, time: number][] }
  /** Open a document from the list of recent files. */
  open: { input: { url: string }; output: true }
  /** Remember the page in the list of recent files. */
  opened: { input: { title: string }; output: true }
  /** Save a file from a page that is not allowed to do so itself. */
  save: { input: { name: string; html: string }; output: true }
}

export type RequestName = keyof Requests
export type RequestMessage = {
  [N in RequestName]: { request: N } & Requests[N]['input']
}[RequestName]

export async function request<N extends RequestName>(
  name: N,
  input: Requests[N]['input'],
): Promise<Requests[N]['output'] | null> {
  try {
    return await chrome.runtime.sendMessage({ ...input, request: name })
  } catch {
    // The extension was updated or removed while the page was open.
    return null
  }
}

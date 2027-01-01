import type { Layout } from './layout'
import type { PartName } from './parts'

/** What was in a document. */
export interface Version {
  /** Passage by passage: a code for all that it says, and its sanitized HTML. */
  passages: [code: string, html: string][]
  /** Which picture each local file had, both as codes. Empty when there was none. */
  pictures: Record<string, string>
}

/** What was in a document when it was read. */
export interface Reading {
  known: Version
  /** It was too long, so only the codes are there, without the text. */
  isCut: boolean
}

/** A small copy of a picture. */
export interface KeptPicture {
  /** A `data:` address. */
  address: string
  /** How wide the picture itself was, in pixels, if it has a size of its own. */
  width?: number
}

/** How far the reader has got with what has changed. */
export interface Progress {
  marks: [key: string, time: number, isSeen: boolean][]
  /** When there was last nothing marked. */
  time: number
  /** The reader has said so without opening the document, so its old text is still kept. */
  isAllRead?: true
  /** The document was not there before, and the reader has not said yet that they know it. */
  isNew?: true
}

/** A document that the reader does not know as it is, and when it was last saved. */
export type Changed = [href: string, time: number, isNew: boolean]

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
  /** Keep a copy of a local picture until the browser closes. Answers with a code for it. */
  keepPicture: { input: { url: string }; output: string }
  /** A copy that was kept. */
  recallPicture: { input: { code: string }; output: KeptPicture }
  /** The style sheets of the viewer, with their fonts inside, for a file that works alone. */
  styles: { input: { parts: PartName[] }; output: string }
  /** What Chrome shows for a local folder. Only a local file may ask. */
  folder: { input: { url: string }; output: string }
  /** The text of a script for a worker, which cannot load it from the extension on every page. */
  script: { input: { name: 'graphviz' | 'plantuml' }; output: string }
  /** The documents of the project that names stand for, as in `[[name]]`. Only a local file may ask. */
  named: { input: { names: string[] }; output: [name: string, href: string][] }
  /** Keep the layout for the project of the page, which may be closing. */
  layout: { input: { layout: Layout }; output: true }
  /**
   * What was searched for in a folder, the newest last, after adding a new text to it. A draft gives
   * way to what the reader writes on.
   */
  searched: { input: { top: string; text?: string; isDraft: boolean }; output: string[] }
  /** Keep a copy of what the tab remembers, or drop it. */
  keep: { input: { key: string; text: string | null }; output: true }
  /** What the tab remembered. */
  recall: { input: object; output: Record<string, string> }
  /** Keep how far the local file in the page was read, and its text when that has changed. */
  keepReading: { input: { progress: Progress; reading?: Reading }; output: true }
  /** How far the local file in the page was read, in any tab, and whether it was not there before. */
  recallReading: { input: {}; output: { kept: [Reading, Progress] | null; isNew: boolean } }
  /** The documents below a folder that are new, or have changed since they were read. */
  changed: { input: { root: string }; output: Changed[] }
  /** Take all documents below a folder for read as they are now. */
  readAll: { input: { root: string }; output: true }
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

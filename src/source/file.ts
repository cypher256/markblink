/** The background reads local files for pages. Any other address is refused. */
export async function openFile(url: string): Promise<Response> {
  if (!url.startsWith('file:///')) throw new Error('Not a local file')
  return fetch(url)
}

/** Reads a local file as UTF-8, or in the given encoding when it is not valid UTF-8. */
export async function readFile(url: string, encoding: string): Promise<string> {
  return decode(await (await openFile(url)).arrayBuffer(), encoding)
}

export function decode(bytes: ArrayBuffer, encoding: string): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder(encoding).decode(bytes)
  }
}

/** The largest text to show, in bytes. */
const LIMIT = 20_000_000

/** Reads a file as text, or answers with nothing when it is something else, or too large. */
export async function readText(url: string): Promise<string | null> {
  const { body } = await openFile(url)
  const pieces: Uint8Array<ArrayBuffer>[] = []
  let length = 0
  for await (const piece of body as unknown as AsyncIterable<Uint8Array<ArrayBuffer>>) {
    length += piece.length
    // Text has no zeros. Leaving the loop stops the reading.
    if (length > LIMIT || (pieces.length === 0 && piece.subarray(0, 8000).includes(0))) return null
    pieces.push(piece)
  }
  const isJapanese = chrome.i18n.getUILanguage().startsWith('ja')
  return decode(await new Blob(pieces).arrayBuffer(), isJapanese ? 'shift_jis' : 'windows-1252')
}

/** How long to wait for the next piece of a folder, in milliseconds. */
const PATIENCE = 2000

/**
 * The page that Chrome shows for a folder. When the reader has no permission for the folder, Chrome
 * may send the beginning and then nothing more, so this gives up after a while.
 */
export async function readFolder(url: string): Promise<string | null> {
  if (!url.endsWith('/')) throw new Error('Not a folder')
  const { body } = await openFile(url)
  const reader = body!.pipeThrough(new TextDecoderStream()).getReader()
  let html = ''
  for (;;) {
    let timer = 0
    const late = new Promise<null>((resolve) => {
      timer = self.setTimeout(() => resolve(null), PATIENCE)
    })
    const piece = await Promise.race([reader.read(), late])
    clearTimeout(timer)
    if (piece === null) {
      reader.cancel().catch(() => {})
      return null
    }
    if (piece.done) return html
    html += piece.value
  }
}

/** Answers without reading the file, so that it can be asked often. */
export async function readModified(url: string): Promise<string | null> {
  const response = await openFile(url)
  await response.body?.cancel()
  return response.headers.get('last-modified')
}

export async function readPicture(url: string): Promise<string | null> {
  const response = await openFile(url)
  const type = response.headers.get('content-type') ?? ''
  return type.startsWith('image/') ? toDataUrl(await response.arrayBuffer(), type) : null
}

export function toDataUrl(buffer: ArrayBuffer, type: string): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return `data:${type};base64,${btoa(binary)}`
}

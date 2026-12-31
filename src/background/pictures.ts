import type { KeptPicture } from '../messages'
import { openFile, toDataUrl } from '../source/file'
import { createQueue } from './in-turn'

const PREFIX = 'picture:'
const SIZES = 'picture-sizes'
/** For all pictures. The texts that were read need as much again of the 10 MB that Chrome allows. */
const LIMIT = 4_000_000
/** A copy that is larger than this is not kept, or it would take the place of too many others. */
const LARGEST = 1_500_000
/** Larger pictures are made smaller, to about what a wide window shows of them. */
const PIXELS = 2_500_000

const inTurn = createQueue()

/**
 * Answers with a code for what is in a local picture, or with nothing when it is not a picture.
 *
 * A file that is written again takes the old picture with it. So a small copy stays in memory until
 * the browser closes, to show the reader later what has changed.
 */
export async function keepPicture(url: string, isKept: boolean): Promise<string | null> {
  const response = await openFile(url)
  const type = response.headers.get('content-type') ?? ''
  if (!type.startsWith('image/')) {
    await response.body?.cancel()
    return null
  }
  const bytes = await response.arrayBuffer()
  const code = await codeOfBytes(bytes)
  if (isKept) await inTurn(() => keep(code, bytes, type)).catch(console.error)
  return code
}

export async function recallPicture(code: string): Promise<KeptPicture | null> {
  const key = PREFIX + code
  return (await chrome.storage.session.get<Record<string, KeptPicture>>(key))[key] ?? null
}

async function keep(code: string, bytes: ArrayBuffer, type: string): Promise<void> {
  const saved = await chrome.storage.session.get<{ [SIZES]?: [string, number][] }>(SIZES)
  const sizes = saved[SIZES] ?? []
  if (sizes.some(([kept]) => kept === code)) return
  const picture = await shrink(bytes, type)
  if (picture.address.length > LARGEST) return
  sizes.push([code, picture.address.length])
  let sum = sizes.reduce((sum, [, size]) => sum + size, 0)
  const old: string[] = []
  while (sum > LIMIT) {
    const [code, size] = sizes.shift()!
    old.push(PREFIX + code)
    sum -= size
  }
  if (old.length > 0) await chrome.storage.session.remove(old)
  await chrome.storage.session.set({ [PREFIX + code]: picture, [SIZES]: sizes })
}

async function shrink(bytes: ArrayBuffer, type: string): Promise<KeptPicture> {
  // Only a page can draw these, and most are small.
  if (type.startsWith('image/svg')) return { address: toDataUrl(bytes, type) }
  const bitmap = await createImageBitmap(new Blob([bytes], { type }))
  const { width, height } = bitmap
  const scale = Math.min(1, Math.sqrt(PIXELS / (width * height)))
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(width * scale)),
    Math.max(1, Math.round(height * scale)),
  )
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const copy = await canvas.convertToBlob({ type: 'image/webp', quality: 0.8 })
  return { address: toDataUrl(await copy.arrayBuffer(), copy.type), width }
}

async function codeOfBytes(bytes: ArrayBuffer): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash.subarray(0, 12), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

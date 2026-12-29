/** Decodes a part of an address, or returns it as it is when that is not possible. */
export function decode(part: string): string {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

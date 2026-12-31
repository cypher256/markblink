/** A code for all that a passage says, and its text for the reader. */
export interface Text {
  readonly code: string
  readonly text: string
}

/** Something that differs between two versions. Each number is a place in one of them. */
export interface Difference {
  /** What was there before, unless it is new. */
  old?: number
  /** What is there now, unless it is gone. */
  now?: number
  /** Where in the new version something is missing: before this place. */
  before?: number
}

/** Comparing every passage with every other must not take longer than a moment. */
const CELLS = 4_000_000
/** How far apart two passages of a changed part may be, and still be one that was rewritten. */
const NEAR = 10
/** Two texts with less than this in common are not shown as one that was rewritten. */
const ALIKE = 0.5

/**
 * What has changed, in the order of the new version. `isOther` finds what has changed in two
 * passages that say the same.
 */
export function compare(
  old: readonly Text[],
  now: readonly Text[],
  isOther: (old: number, now: number) => boolean = () => false,
): Difference[] {
  const pairs = matchInOrder(
    old.map(({ code }) => code),
    now.map(({ code }) => code),
  )
  const isKept = new Set(pairs.map(([i]) => i))
  const isKnown = new Set(pairs.map(([, j]) => j))
  // What has only moved says nothing new.
  const elsewhere = Map.groupBy(
    old.map(({ code }, i) => ({ code, i })).filter(({ i }) => !isKept.has(i)),
    ({ code }) => code,
  )
  const differences: Difference[] = pairs
    .filter(([i, j]) => isOther(i, j))
    .map(([i, j]) => ({ old: i, now: j }))
  now.forEach(({ code }, j) => {
    const moved = isKnown.has(j) ? undefined : elsewhere.get(code)?.shift()
    if (!moved) return
    isKept.add(moved.i)
    isKnown.add(j)
    if (isOther(moved.i, j)) differences.push({ old: moved.i, now: j })
  })

  let [i, j] = [0, 0]
  for (const [nextI, nextJ] of [...pairs, [old.length, now.length] as const]) {
    const gone = range(i, nextI).filter((i) => !isKept.has(i))
    const added = range(j, nextJ).filter((j) => !isKnown.has(j))
    differences.push(...pairUp(old, now, gone, added, nextJ))
    ;[i, j] = [nextI + 1, nextJ + 1]
  }
  const placeOf = ({ now, before }: Difference) => now ?? before! - 0.5
  return differences.sort((a, b) => placeOf(a) - placeOf(b) || (a.old ?? 0) - (b.old ?? 0))
}

/** Finds which passages of a changed part were rewritten. The others are gone, or new. */
function pairUp(
  old: readonly Text[],
  now: readonly Text[],
  gone: number[],
  added: number[],
  end: number,
): Difference[] {
  const pieces = new Map(gone.map((i) => [i, piecesOf(old[i]!.text)]))
  // One that is much longer than the other cannot have half of its letters in common with it.
  const isFar = (a: string, b: string) => a.length > 4 * b.length || b.length > 4 * a.length
  const scores: [score: number, i: number, j: number][] = []
  added.forEach((j, place) => {
    const text = piecesOf(now[j]!.text)
    const middle = Math.round((place * gone.length) / added.length)
    for (const i of gone.slice(Math.max(0, middle - NEAR), middle + NEAR + 1)) {
      // Much may follow a short text, or come before it.
      const isLonger = isPartOf(old[i]!.text, now[j]!.text) || isPartOf(now[j]!.text, old[i]!.text)
      const score = Math.max(
        isLonger ? ALIKE : 0,
        isFar(old[i]!.text, now[j]!.text) ? 0 : likeness(pieces.get(i)!, text),
      )
      if (score >= ALIKE) scores.push([score, i, j])
    }
  })
  const oldOf = new Map<number, number>()
  const nowOf = new Map<number, number>()
  for (const [, i, j] of scores.sort(([a], [b]) => b - a)) {
    if (nowOf.has(i) || oldOf.has(j)) continue
    nowOf.set(i, j)
    oldOf.set(j, i)
  }
  const found: Difference[] = added.map((j) => ({ old: oldOf.get(j), now: j }))
  // What is gone was before the next one that is still there, where something new may have come
  // instead.
  const nextOf = new Map<number, number>()
  let next = end
  for (const i of gone.toReversed()) nextOf.set(i, (next = nowOf.get(i) ?? next))
  const fresh = added.filter((j) => !oldOf.has(j))
  let last = -1
  let instead = 0
  for (const i of gone) {
    const place = nowOf.get(i)
    if (place !== undefined) {
      last = Math.max(last, place)
      continue
    }
    while (instead < fresh.length && fresh[instead]! < last) instead++
    found.push({ old: i, before: Math.min(fresh[instead] ?? end, nextOf.get(i)!) })
  }
  return found
}

const isPartOf = (part: string, text: string) =>
  part !== '' && (text.startsWith(part) || text.endsWith(part))

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i)

/** The longest list of pairs that are the same and in the same order in both. */
export function matchInOrder(a: readonly string[], b: readonly string[]): [number, number][] {
  const pairs: [number, number][] = []
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) pairs.push([start, start++])
  let [endA, endB] = [a.length, b.length]
  const tail: [number, number][] = []
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) tail.push([--endA, --endB])

  const [rows, columns] = [endA - start, endB - start]
  if (rows * columns <= CELLS) {
    // How long the list can be from each place on.
    const width = columns + 1
    const lengths = new Uint16Array((rows + 1) * width)
    for (let i = rows - 1; i >= 0; i--) {
      for (let j = columns - 1; j >= 0; j--) {
        const at = i * width + j
        lengths[at] =
          a[start + i] === b[start + j]
            ? lengths[at + width + 1]! + 1
            : Math.max(lengths[at + width]!, lengths[at + 1]!)
      }
    }
    let [i, j] = [0, 0]
    while (i < rows && j < columns) {
      const at = i * width + j
      if (a[start + i] === b[start + j]) pairs.push([start + i++, start + j++])
      else if (lengths[at + width]! >= lengths[at + 1]!) i++
      else j++
    }
  }
  return [...pairs, ...tail.reverse()]
}

/** All pairs of letters in a text, each as often as it is there. */
function piecesOf(text: string): Map<string, number> {
  const letters = text.replace(/\s+/g, '')
  const pieces = new Map<string, number>()
  for (let i = 0; i < Math.max(1, letters.length - 1); i++) {
    const piece = letters.slice(i, i + 2)
    pieces.set(piece, (pieces.get(piece) ?? 0) + 1)
  }
  return pieces
}

/** From 0, when two texts have nothing in common, to 1. */
function likeness(a: Map<string, number>, b: Map<string, number>): number {
  let same = 0
  let all = 0
  for (const count of a.values()) all += count
  for (const [piece, count] of b) {
    all += count
    same += Math.min(count, a.get(piece) ?? 0)
  }
  return (2 * same) / all
}

/** A part of a text that is in both versions, only in the old one, or only in the new one. */
export type Piece = [kind: 'same' | 'old' | 'new', text: string]

/** Splits two versions of a text into what is the same and what is not, word by word. */
export function compareWords(old: string, now: string): Piece[] {
  const words = new Intl.Segmenter(undefined, { granularity: 'word' })
  const [a, b] = [old, now].map((text) => [...words.segment(text)].map(({ segment }) => segment))
  const pieces: Piece[] = []
  const add = (kind: Piece[0], text: string) => {
    const last = pieces.at(-1)
    if (last?.[0] === kind) last[1] += text
    else if (text) pieces.push([kind, text])
  }
  let [i, j] = [0, 0]
  for (const [nextI, nextJ] of [...matchInOrder(a!, b!), [a!.length, b!.length] as const]) {
    add('old', a!.slice(i, nextI).join(''))
    add('new', b!.slice(j, nextJ).join(''))
    add('same', a![nextI] ?? '')
    ;[i, j] = [nextI + 1, nextJ + 1]
  }
  return pieces
}

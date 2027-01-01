import { request } from './messages'

/**
 * Large libraries are separate scripts, loaded only into pages that need them. Each script hands
 * over one function.
 */
export interface Parts {
  code: (code: string, language: string) => Promise<string | null>
  math: (tex: string, display: boolean) => string
  mermaid: (source: string, theme: 'light' | 'dark') => Promise<string>
  'mermaid-common': (source: string, theme: 'light' | 'dark') => Promise<string>
}

export type PartName = keyof Parts

const PART_NAMES: PartName[] = ['code', 'math', 'mermaid-common', 'mermaid']
const store = globalThis as typeof globalThis & { markblinkParts?: Partial<Parts> }
const loading = new Map<PartName, Promise<unknown>>()

export function providePart<N extends PartName>(name: N, part: Parts[N]): void {
  store.markblinkParts = { ...store.markblinkParts, [name]: part }
}

/** A part that is already in the page. */
export const readyPart = <N extends PartName>(name: N): Parts[N] | undefined =>
  store.markblinkParts?.[name]

export async function loadPart<N extends PartName>(name: N): Promise<Parts[N] | undefined> {
  if (!store.markblinkParts?.[name]) {
    const load = loading.get(name) ?? request('load', { part: name })
    loading.set(name, load)
    await load
    loading.delete(name)
  }
  return store.markblinkParts?.[name]
}

export const loadedParts = () => PART_NAMES.filter((name) => store.markblinkParts?.[name])

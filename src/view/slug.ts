/** Makes heading ids the way GitHub does, so that links written for GitHub also work here. */
export class Slugger {
  readonly #used = new Set<string>()

  /** Keeps an id that the document already uses from being given to a heading. */
  reserve(id: string): void {
    this.#used.add(id)
  }

  slug(heading: string): string {
    const base = heading
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '')
      .replaceAll(' ', '-')
    let id = base
    for (let n = 1; this.#used.has(id); n++) id = `${base}-${n}`
    this.#used.add(id)
    return id
  }
}

/** Lets one work wait for the one before, because more than one tab may ask at the same time. */
export function createQueue(): <T>(work: () => Promise<T>) => Promise<T> {
  let working: Promise<unknown> = Promise.resolve()
  return (work) => {
    const result = working.catch(() => {}).then(work)
    working = result
    return result
  }
}

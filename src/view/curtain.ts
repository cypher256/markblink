const { style, dataset } = document.documentElement

/**
 * Keeps the raw text, and a white page in dark mode, from flashing before the document is ready.
 * Without `display`, Chrome also spends no time on the layout of the raw text.
 */
export function hidePage(): void {
  style.colorScheme = 'light dark'
  style.display = 'none'
}

/** Shows what is around the text, which is not ready yet. */
export function showFrame(): void {
  dataset.waiting = ''
  style.removeProperty('color-scheme')
  style.removeProperty('display')
}

export function showPage(): void {
  delete dataset.waiting
  style.removeProperty('color-scheme')
  style.removeProperty('display')
}

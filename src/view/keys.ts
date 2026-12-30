const isMac = /Mac/.test(navigator.platform)

/** The keys of a button, or those that search in editors, too. */
type Kind = 'button' | 'search'

/** How the keys are written for the reader. */
export const nameKeys = (letter: string, kind: Kind = 'button'): string =>
  kind === 'search'
    ? isMac
      ? `⇧⌘${letter}`
      : `Ctrl+Shift+${letter}`
    : isMac
      ? `⌥⇧${letter}`
      : `Alt+Shift+${letter}`

/** The same for `aria-keyshortcuts`. */
export const ariaKeys = (letter: string, kind: Kind = 'button'): string =>
  `${kind === 'button' ? 'Alt' : isMac ? 'Meta' : 'Control'}+Shift+${letter}`

export function isPressed(event: KeyboardEvent, letter: string, kind: Kind = 'button'): boolean {
  const { altKey, ctrlKey, metaKey, shiftKey, key, code } = event
  const [main, other] = isMac ? [metaKey, ctrlKey] : [ctrlKey, metaKey]
  const isKind = kind === 'button' ? altKey && !main : main && !altKey
  if (!shiftKey || other || !isKind) return false
  // Alt changes the letter on a Mac, and some keyboards have no Latin letters.
  return /^[a-z]$/i.test(key) ? key.toUpperCase() === letter : code === `Key${letter}`
}

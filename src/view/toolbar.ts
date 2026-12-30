import { button, describe, type Icon } from './button'

interface Shortcut {
  /** The letter used together with Alt and Shift. */
  key: string
  run: () => unknown
}

export interface Action extends Shortcut {
  icon: Icon
  label: string
  /** Where the button is: before the text, or after it. */
  side: 'start' | 'end'
}

const isMac = /Mac/.test(navigator.platform)

/**
 * The buttons in the corners. Each has a shortcut, shown with its name. They leave while the reader
 * moves down the text, and come back on the way up.
 */
export class Toolbar {
  readonly element = document.createElement('div')
  readonly #buttons = new Map<string, HTMLButtonElement>()

  constructor(actions: Action[], others: Shortcut[]) {
    this.element.className = 'toolbar ui'
    for (const side of ['start', 'end'] as const) {
      const group = document.createElement('div')
      for (const action of actions.filter((action) => action.side === side)) {
        const element = button(action.icon, action.label, action.run)
        const keys = isMac ? `⌥⇧${action.key}` : `Alt+Shift+${action.key}`
        describe(element, `${element.title} (${keys})`)
        element.setAttribute('aria-keyshortcuts', `Alt+Shift+${action.key}`)
        this.#buttons.set(action.label, element)
        group.append(element)
      }
      this.element.append(group)
    }
    addEventListener('keydown', (event) => {
      if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return
      // `code`, because Alt changes the letter itself on a Mac.
      const action = [...actions, ...others].find(({ key }) => event.code === `Key${key}`)
      if (!action) return
      event.preventDefault()
      action.run()
    })
    this.#hideWhileReading()
  }

  #hideWhileReading(): void {
    let last = scrollY
    addEventListener(
      'scroll',
      () => {
        const moved = scrollY - last
        if (Math.abs(moved) < 8) return
        last = scrollY
        this.element.classList.toggle('away', moved > 0 && scrollY > 80)
      },
      { passive: true },
    )
  }

  setHidden(label: string, hidden: boolean): void {
    this.#buttons.get(label)!.hidden = hidden
  }

  setPressed(label: string, pressed: boolean): void {
    this.#buttons.get(label)!.ariaPressed = String(pressed)
  }
}

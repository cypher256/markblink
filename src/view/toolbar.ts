import { button, describe, type Icon } from './button'
import { ariaKeys, isPressed, nameKeys } from './keys'

export interface Action {
  /** The letter used together with Alt and Shift. */
  key: string
  run: () => unknown
  icon: Icon
  label: string
  /** Where the button is: before the path, or after it, with others that do the same kind of thing. */
  side: Side
}

const SIDES = ['start', 'changes', 'view', 'end'] as const
type Side = (typeof SIDES)[number]

/**
 * The header, with the buttons. Each has a shortcut, shown with its name. All of it leaves while the
 * reader moves down the text, and comes back on the way up.
 */
export class Toolbar {
  readonly element = document.createElement('div')
  readonly #groups = new Map<Side, HTMLElement>()
  readonly #buttons = new Map<string, HTMLButtonElement>()

  constructor(actions: Action[]) {
    this.element.className = 'toolbar ui'
    for (const side of SIDES) {
      const group = document.createElement('div')
      for (const action of actions.filter((action) => action.side === side)) {
        const element = button(action.icon, action.label, action.run)
        describe(element, `${element.title} (${nameKeys(action.key)})`)
        element.setAttribute('aria-keyshortcuts', ariaKeys(action.key))
        this.#buttons.set(action.label, element)
        group.append(element)
      }
      group.className = `toolbar-${side}`
      this.#groups.set(side, group)
      this.element.append(group)
    }
    addEventListener('keydown', (event) => {
      const action = actions.find(({ key }) => isPressed(event, key))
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

  group(side: Side): HTMLElement {
    return this.#groups.get(side)!
  }

  setHidden(label: string, hidden: boolean): void {
    this.#buttons.get(label)!.hidden = hidden
  }

  setPressed(label: string, pressed: boolean): void {
    this.#buttons.get(label)!.ariaPressed = String(pressed)
  }
}

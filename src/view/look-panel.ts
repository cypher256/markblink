import { DEFAULTS, LIMITS, type Look, lookOf, saveCss, saveSettings } from '../settings'
import type { LayoutKeeper } from './layout-keeper'
import { applyCss, applyLook } from './look'

const text = (name: string) => chrome.i18n.getMessage(name)

/**
 * Changes how the text looks while it stays in view. Each change shows at once, and one button
 * switches between the look before and after the changes.
 */
export class LookPanel {
  readonly element = document.createElement('section')
  #look: Look
  #before: Look
  #timer = 0
  #css: string
  #cssBefore: string
  #cssTimer = 0
  readonly #editor = document.createElement('textarea')
  readonly #sliders = new Map<string, HTMLInputElement>()

  constructor(
    look: Look,
    css: string,
    private readonly layout: LayoutKeeper,
    /** Called when the reader closes the panel with a key. */
    private readonly closed: () => void,
    /** Shows the width of the sidebar, which the reader may just be dragging. */
    private readonly showSidebarWidth: (width: number) => void,
  ) {
    this.#look = lookOf(look)
    this.#before = this.#look
    this.#css = this.#cssBefore = css
    this.element.className = 'look-panel ui'
    this.element.id = 'markblink-look'
    this.element.hidden = true
    this.element.setAttribute('aria-label', text('look'))
    this.element.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') this.closed()
    })
    addEventListener('pagehide', () => this.#save())
    this.#draw()
  }

  /** Follows a change made in another tab. */
  follow(look: Look): void {
    if (this.#timer) return
    this.#look = lookOf(look)
    this.#apply(this.#look)
    if (this.element.hidden) this.#draw()
  }

  /** Takes the width that the reader has given the sidebar at its edge. */
  setSidebarWidth(sidebarWidth: number): void {
    this.#change({ sidebarWidth })
    const slider = this.#sliders.get('sidebarWidth')!
    slider.value = String(sidebarWidth)
    slider.nextElementSibling!.textContent = `${sidebarWidth}px`
  }

  #apply(look: Look): void {
    applyLook(look)
    this.showSidebarWidth(look.sidebarWidth)
  }

  followCss(css: string): void {
    if (this.#cssTimer || css === this.#css) return
    this.#css = css
    this.#editor.value = css
    applyCss(css)
  }

  toggle(open = this.element.hidden !== false): boolean {
    if (open) {
      this.#before = this.#look
      this.#cssBefore = this.#css
    } else this.#show(false)
    this.element.hidden = !open
    this.#draw()
    return open
  }

  /** Saves what is still waiting to be saved. */
  #save(): void {
    if (this.#timer) void saveSettings({ font: this.#look.font })
    if (this.#cssTimer) void saveCss(this.#css)
    clearTimeout(this.#timer)
    clearTimeout(this.#cssTimer)
    this.#timer = this.#cssTimer = 0
  }

  /** Shows the look from when the panel was opened, or the current one. */
  #show(before: boolean): void {
    this.#compare.ariaPressed = String(before)
    this.#apply(before ? this.#before : this.#look)
    applyCss(before ? this.#cssBefore : this.#css)
  }

  #changeCss(css: string): void {
    this.#css = css
    this.#compare.disabled = false
    this.#show(false)
    clearTimeout(this.#cssTimer)
    this.#cssTimer = window.setTimeout(() => this.#save(), 400)
  }

  #change(changes: Partial<Look>): void {
    this.#look = { ...this.#look, ...changes }
    this.#compare.disabled = false
    this.#show(false)
    const { font, ...layout } = changes
    if (Object.keys(layout).length > 0) {
      this.layout.change(layout)
      this.layoutChanged()
    }
    if (font === undefined) return
    // Chrome limits how often synced settings are saved.
    clearTimeout(this.#timer)
    this.#timer = window.setTimeout(() => this.#save(), 400)
  }

  /** The layout can be used for other documents again after it changes. */
  layoutChanged(): void {
    for (const button of this.element.querySelectorAll<HTMLButtonElement>('.look-share button')) {
      button.disabled = false
    }
  }

  readonly #compare = document.createElement('button')

  #draw(): void {
    const compare = this.#compare
    compare.type = 'button'
    compare.className = 'text-button'
    compare.textContent = text('lookBefore')
    compare.ariaPressed = 'false'
    compare.disabled = true
    compare.onclick = () => this.#show(compare.ariaPressed !== 'true')
    const reset = document.createElement('button')
    reset.type = 'button'
    reset.className = 'text-button'
    reset.textContent = text('lookReset')
    reset.onclick = () => {
      this.#change(lookOf(DEFAULTS))
      const { disabled } = compare
      this.#draw()
      compare.disabled = disabled
      this.element.querySelector<HTMLElement>('.look-reset')?.focus()
    }
    reset.classList.add('look-reset')
    const footer = document.createElement('div')
    footer.className = 'look-footer'
    footer.append(compare, reset)
    this.element.replaceChildren(
      this.#heading('lookThisFile'),
      this.#choice('theme', ['auto', 'light', 'dark']),
      this.#slider('textWidth', 'textWidth'),
      this.#slider('sidebarWidth', 'menuWidth'),
      this.#share(),
      this.#heading('lookAllFiles'),
      this.#choice('font', ['sans', 'serif', 'mono']),
      this.#cssEditor(),
      footer,
    )
  }

  #heading(name: string): HTMLElement {
    const heading = document.createElement('h2')
    heading.textContent = text(name)
    return heading
  }

  /** Says that this document keeps its layout, and offers the same one for others. */
  #share(): HTMLElement {
    const share = document.createElement('div')
    share.className = 'look-share'
    const help = document.createElement('p')
    help.textContent = text('layoutHelp')
    share.append(help)
    const actions = {
      layoutFolder: () => this.layout.useForFolder(),
      layoutAll: () => this.layout.useForAll(),
    }
    for (const [name, action] of Object.entries(actions)) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'text-button'
      button.textContent = text(name)
      button.addEventListener('click', async () => {
        // One at a time. A change made from here on enables both again.
        const buttons = [...share.querySelectorAll('button')]
        for (const each of buttons) each.disabled = true
        await action()
        for (const each of buttons) if (each !== button) each.disabled = false
      })
      share.append(button)
    }
    return share
  }

  #choice<K extends 'theme' | 'font'>(name: K, values: Look[K][]): HTMLElement {
    const group = document.createElement('fieldset')
    const legend = document.createElement('legend')
    legend.textContent = text(name)
    group.append(legend)
    for (const value of values) {
      const label = document.createElement('label')
      const input = document.createElement('input')
      input.type = 'radio'
      input.name = `markblink-${name}`
      input.checked = this.#look[name] === value
      input.addEventListener('change', () => this.#change({ [name]: value }))
      label.append(input, text(`${name}_${value}`))
      group.append(label)
    }
    return group
  }

  #cssEditor(): HTMLElement {
    const details = document.createElement('details')
    details.className = 'look-css'
    details.open = this.#css !== ''
    const summary = document.createElement('summary')
    summary.textContent = text('ownCss')
    const editor = this.#editor
    editor.value = this.#css
    editor.rows = 6
    editor.spellcheck = false
    editor.placeholder = '.markblink h1 { color: teal }'
    editor.setAttribute('aria-label', text('ownCss'))
    editor.oninput = () => this.#changeCss(editor.value)
    details.append(summary, editor)
    return details
  }

  #slider(name: 'textWidth' | 'sidebarWidth', title: string): HTMLElement {
    const label = document.createElement('label')
    label.className = 'look-slider'
    const input = document.createElement('input')
    input.type = 'range'
    for (const [key, value] of Object.entries(LIMITS[name])) {
      input.setAttribute(key, String(value))
    }
    input.value = String(this.#look[name])
    this.#sliders.set(name, input)
    const shown = document.createElement('output')
    const show = () => (shown.textContent = `${input.value}px`)
    show()
    input.addEventListener('input', () => {
      show()
      this.#change({ [name]: Number(input.value) })
    })
    label.append(text(title), input, shown)
    return label
  }
}

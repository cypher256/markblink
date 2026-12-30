import { DEFAULTS, LIMITS, type Look, lookOf, saveCss, saveSettings } from '../settings'
import type { LayoutKeeper } from './layout-keeper'
import { applyCss, applyLook } from './look'
import { buildOutsideLink } from './outside-link'

const text = (name: string, value?: string) => chrome.i18n.getMessage(name, value)
const isLocal = location.protocol === 'file:'

/**
 * Changes how the text looks while it stays in view. Each change shows at once, and one button
 * switches between the look before and after the changes.
 */
export class LookPanel {
  readonly element = document.createElement('section')
  #look: Look
  #before: Look
  #timer = 0
  /** What counts for more than this document, and is not saved yet. */
  #unsaved: Partial<Look> = {}
  #css: string
  #cssBefore: string
  #cssTimer = 0
  readonly #editor = document.createElement('textarea')
  /** Shows the current value of each item. */
  readonly #items = new Map<keyof Look | 'css', () => void>()

  constructor(
    look: Look,
    css: string,
    private readonly layout: LayoutKeeper,
    /** Called when the reader closes the panel with a key. */
    private readonly closed: () => void,
    /** Shows the width of the sidebar, which the reader may just be dragging. */
    private readonly showSidebarWidth: (width: number) => void,
    private readonly saveSidebarWidth: (width: number) => void,
    /** The folder at the top of the tree. */
    private readonly top: () => Promise<string>,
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

  /** Follows a change made in another tab, but keeps what still has to be saved here. */
  follow(look: Look): void {
    this.#look = { ...lookOf(look), ...this.#unsaved }
    this.#apply(this.#look)
    for (const show of this.#items.values()) show()
  }

  /** The chosen width, also while the one from before is shown. */
  get sidebarWidth(): number {
    return this.#look.sidebarWidth
  }

  /** Takes the width that the reader has given the sidebar at its edge. */
  setSidebarWidth(sidebarWidth: number): void {
    this.#change({ sidebarWidth })
  }

  #apply(look: Look): void {
    applyLook(look)
    this.showSidebarWidth(look.sidebarWidth)
  }

  followCss(css: string): void {
    if (this.#cssTimer || css === this.#css) return
    this.#css = css
    this.#editor.value = css
    this.#items.get('css')!()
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
    const { font, sidebarWidth } = this.#unsaved
    if (font !== undefined) void saveSettings({ font })
    if (sidebarWidth !== undefined) this.saveSidebarWidth(sidebarWidth)
    if (this.#cssTimer) void saveCss(this.#css)
    clearTimeout(this.#timer)
    clearTimeout(this.#cssTimer)
    this.#timer = this.#cssTimer = 0
    this.#unsaved = {}
  }

  /** Shows the look from when the panel was opened, or the current one. */
  #show(before: boolean): void {
    this.#compare.ariaPressed = String(before)
    this.#apply(before ? this.#before : this.#look)
    applyCss(before ? this.#cssBefore : this.#css)
  }

  #changeCss(css: string): void {
    this.#css = css
    this.#items.get('css')!()
    this.#compare.disabled = false
    this.#show(false)
    clearTimeout(this.#cssTimer)
    this.#cssTimer = window.setTimeout(() => this.#save(), 400)
  }

  #change(changes: Partial<Look>): void {
    this.#look = { ...this.#look, ...changes }
    for (const name of Object.keys(changes)) this.#items.get(name as keyof Look)!()
    this.#compare.disabled = false
    this.#show(false)
    const { font, sidebarWidth, ...layout } = changes
    if (Object.keys(layout).length > 0) {
      this.layout.change(layout)
      this.layoutChanged()
    }
    if (font !== undefined) this.#unsaved.font = font
    if (sidebarWidth !== undefined) this.#unsaved.sidebarWidth = sidebarWidth
    if (font === undefined && sidebarWidth === undefined) return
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
    const help = buildOutsideLink(text('helpUrl'), text('help'))
    help.className = 'look-help'
    const version = document.createElement('p')
    version.className = 'look-version'
    version.textContent = `Markblink ${chrome.runtime.getManifest().version}`
    this.element.replaceChildren(
      this.#heading('lookThisFile'),
      this.#choice('theme', ['auto', 'light', 'dark']),
      this.#slider('textWidth', 'textWidth'),
      this.#share(),
      this.#heading(isLocal ? 'lookThisTree' : 'lookThisSite'),
      this.#slider('sidebarWidth', 'menuWidth'),
      this.#heading('lookAllFiles'),
      this.#choice('font', ['sans', 'serif', 'mono']),
      this.#cssEditor(),
      footer,
      help,
      version,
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
      ...(isLocal && { layoutTree: async () => this.layout.useForFolder(await this.top()) }),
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

  /**
   * Says whether an item has its default, or else what the default is. Pressing it then chooses the
   * default for this item alone.
   */
  #defaultOf<K extends keyof Look>(name: K, show: (value: Look[K]) => string): HTMLElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'look-default'
    button.addEventListener('click', () => {
      if (this.#look[name] !== DEFAULTS[name]) this.#change({ [name]: DEFAULTS[name] })
    })
    this.#items.set(name, () => {
      const isDefault = this.#look[name] === DEFAULTS[name]
      button.textContent = isDefault
        ? text('isDefault')
        : text('defaultIs', show(DEFAULTS[name] as Look[K]))
      button.title = isDefault ? '' : text('useDefault')
      // Not `disabled`, which would take the focus away from the reader who has just pressed it.
      button.ariaDisabled = String(isDefault)
      button.classList.toggle('is-default', isDefault)
    })
    return button
  }

  /** The title of an item, and its default at the other end of the line. */
  #title(name: string, ...rest: HTMLElement[]): HTMLElement {
    const line = document.createElement('div')
    line.className = 'look-title'
    const title = document.createElement('span')
    title.id = `markblink-title-${name}`
    title.textContent = text(name)
    line.append(title, ...rest)
    return line
  }

  #choice<K extends 'theme' | 'font'>(name: K, values: Look[K][]): HTMLElement {
    const group = document.createElement('div')
    group.className = 'look-choice'
    group.role = 'radiogroup'
    group.setAttribute('aria-labelledby', `markblink-title-${name}`)
    const inputs = values.map((value) => {
      const label = document.createElement('label')
      const input = document.createElement('input')
      input.type = 'radio'
      input.name = `markblink-${name}`
      input.addEventListener('change', () => this.#change({ [name]: value }))
      label.append(input, text(`${name}_${value}`))
      group.append(label)
      return input
    })
    const item = document.createElement('div')
    item.append(
      this.#title(
        name,
        this.#defaultOf(name, (value) => text(`${name}_${value}`)),
      ),
      group,
    )
    this.#showing(name, (value) => inputs.forEach((x, i) => (x.checked = values[i] === value)))
    return item
  }

  /** Lets an item follow its value, wherever that was changed. */
  #showing<K extends keyof Look>(name: K, show: (value: Look[K]) => void): void {
    const showDefault = this.#items.get(name)!
    const update = () => {
      show(this.#look[name])
      showDefault()
    }
    this.#items.set(name, update)
    update()
  }

  #cssEditor(): HTMLElement {
    const details = document.createElement('details')
    details.className = 'look-css'
    details.open = this.#css !== ''
    const summary = document.createElement('summary')
    // Only words, because the reader's own work must not be gone with one press.
    const state = document.createElement('span')
    state.className = 'look-default'
    const update = () => {
      const isDefault = this.#css.trim() === ''
      state.textContent = isDefault ? text('isDefault') : text('defaultIs', text('ownCssNone'))
      state.classList.toggle('is-default', isDefault)
    }
    this.#items.set('css', update)
    update()
    const title = document.createElement('span')
    title.textContent = text('ownCss')
    summary.append(title, state)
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
    const { min, max, step } = LIMITS[name]
    const input = document.createElement('input')
    input.type = 'range'
    input.min = String(min)
    input.max = String(max)
    input.step = String(step)
    input.setAttribute('aria-labelledby', `markblink-title-${title}`)
    input.addEventListener('input', () => this.#change({ [name]: Number(input.value) }))
    const shown = document.createElement('output')
    const track = document.createElement('div')
    track.className = 'look-track'
    track.style.setProperty('--default', String((DEFAULTS[name] - min) / (max - min)))
    track.append(input)
    const item = document.createElement('div')
    item.className = 'look-slider'
    item.append(
      this.#title(
        title,
        this.#defaultOf(name, (value) => `${value}px`),
        shown,
      ),
      track,
    )
    this.#showing(name, (value) => {
      input.value = String(value)
      shown.textContent = `${value}px`
    })
    return item
  }
}

import type { Look } from '../settings'

/** Changes only attributes and variables that the style sheet uses, so the page follows at once. */
export function applyLook({ theme, font, lines, textWidth }: Omit<Look, 'sidebarWidth'>): void {
  const { dataset, style } = document.documentElement
  dataset.theme = theme
  dataset.font = font
  dataset.lines = lines
  style.setProperty('--content-width', `${textWidth}px`)
}

const ownStyle = document.createElement('style')
ownStyle.id = 'markblink-own-css'

/** The style sheet of the viewer is in a layer, so this wins without `!important`. */
export function applyCss(css: string): void {
  ownStyle.textContent = css
  if (!ownStyle.isConnected) document.head.append(ownStyle)
}

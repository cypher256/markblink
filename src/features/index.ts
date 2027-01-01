import { full as emoji } from 'markdown-it-emoji'
import mark from 'markdown-it-mark'
import { code } from './code/code'
import { copyButton } from './code/copy-button'
import { diagram } from './diagram/diagram'
import type { Feature } from './feature'
import { headingLink } from './heading-link'
import { math } from './math/math'
import { wikiLink } from './wiki-link'
import { zoom } from './zoom'

export const features: Feature[] = [
  // `:smile:`, but not `:)`, which people also write to mean just that.
  { name: 'emoji', sign: /:[\w+-]+:/, syntax: (md) => md.use(emoji, { shortcuts: {} }) },
  // `==marked==`
  { name: 'mark', syntax: (md) => md.use(mark) },
  wikiLink,
  headingLink,
  math,
  diagram,
  code,
  copyButton,
  zoom,
]

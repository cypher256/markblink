import { loadPart, type Parts, readyPart } from '../../parts'
import { type Feature, findAll } from '../feature'

/** Beyond this, colors cost more time than they are worth. */
const MAX_LENGTH = 200_000

/** This much can be colored without the reader noticing. */
const EARLY_LENGTH = 5000

const colored = new WeakSet<Element>()

export const code: Feature = {
  name: 'code',
  async early(blocks) {
    const highlight = readyPart('code')
    if (!highlight) return
    let length = 0
    for (const sample of findSamples(blocks)) {
      length += sample.textContent.length
      if (length > EARLY_LENGTH) return
      await color(sample, highlight)
    }
  },
  async enhance(blocks) {
    const samples = findSamples(blocks).filter(
      (sample) => !colored.has(sample) && sample.textContent.length <= MAX_LENGTH,
    )
    if (samples.length === 0) return
    const highlight = await loadPart('code')
    if (highlight) for (const sample of samples) await color(sample, highlight)
  },
}

const findSamples = (blocks: Element[]) => findAll(blocks, 'pre > code[class*="language-"]')

async function color(sample: HTMLElement, highlight: Parts['code']): Promise<void> {
  colored.add(sample)
  const language = /\blanguage-(\S+)/.exec(sample.className)?.[1] ?? ''
  const html = await highlight(sample.textContent, language)
  if (html) sample.innerHTML = html
}

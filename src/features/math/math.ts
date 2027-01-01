import { loadPart } from '../../parts'
import { type Feature, findAll } from '../feature'
import { mathSyntax } from './syntax'

export const math: Feature = {
  name: 'math',
  syntax: mathSyntax,
  async early(blocks) {
    // It arrives while the text is shown.
    if (findFormulas(blocks).length > 0) void loadPart('math')
  },
  async enhance(blocks) {
    const formulas = findFormulas(blocks)
    if (formulas.length === 0) return
    const render = await loadPart('math')
    if (!render) return
    for (const formula of formulas) {
      const display = formula.classList.contains('math-display')
      formula.innerHTML = render(formula.textContent, display)
    }
  },
}

const findFormulas = (blocks: Element[]) => findAll(blocks, '.math')

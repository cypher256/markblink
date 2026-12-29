import MarkdownIt from 'markdown-it'
import { expect, test } from 'vitest'
import { mathSyntax } from '../../src/features/math/syntax'

const render = (text: string) => new MarkdownIt({ html: true }).use(mathSyntax).render(text).trim()

test('inline', () => {
  expect(render('a $x_1 + x_2$ b')).toBe('<p>a <span class="math">x_1 + x_2</span> b</p>')
  expect(render('$`a*b*c`$')).toBe('<p><span class="math">a*b*c</span></p>')
  expect(render('$a<b$')).toContain('a&lt;b')
  expect(render('（$x$）')).toContain('<span class="math">x</span>')
})

test('display', () => {
  expect(render('$$\na\n$$')).toBe('<div class="math math-display">a</div>')
  expect(render('Text\n$$a\n\nb$$\nText')).toContain('<div class="math math-display">a\n\nb</div>')
  expect(render('```math\n\\frac{1}{2}\n```')).toBe(
    '<div class="math math-display">\\frac{1}{2}</div>',
  )
  expect(render('a $$b$$ c')).toContain('<span class="math math-display">b</span>')
  expect(render('- item\n\n  $$\n  a\n  $$')).toContain('<div class="math math-display">a</div>')
})

test.each([
  'It costs $5 and $10.',
  'From $5-$10',
  '$ not math $',
  'Only one $ here',
  '\\$x$ is escaped',
  '`$x$`',
  '$$\nnever ends',
])('leaves %j alone', (text) => {
  expect(render(text)).not.toContain('class="math')
})

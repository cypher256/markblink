import { expect, test } from 'vitest'
import { splitHtml } from '../../src/view/source-view'

test('cuts colored code into lines that stand alone', () => {
  expect(splitHtml('a &lt;b\n<span class="x">c\n<span class="y">d\ne</span></span> f\n')).toEqual([
    'a &lt;b',
    '<span class="x">c</span>',
    '<span class="x"><span class="y">d</span></span>',
    '<span class="x"><span class="y">e</span></span> f',
    '',
  ])
})

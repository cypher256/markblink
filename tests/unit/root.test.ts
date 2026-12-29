import { expect, test } from 'vitest'
import { chooseRoot } from '../../src/folder/root'

const page = (...names: string[]) =>
  names.map((name) => `<script>addRow("${name}","${name}",0,1,"1 B",1,"x");</script>`).join('\n')
const choose = (folders: Record<string, string | null>) =>
  chooseRoot(Object.entries(folders).map(([path, html]) => ({ url: `file://${path}`, html })))

test('prefers the repository to a package inside it', () => {
  const html = { '/w/repo/pkg/docs/': page('a.md'), '/w/repo/pkg/': page('package.json') }
  expect(choose({ ...html, '/w/repo/': page('.git') })).toBe('file:///w/repo/')
  expect(choose({ ...html, '/w/repo/': page('x') })).toBe('file:///w/repo/pkg/')
})

test('goes up through folders with notes when there is no project', () => {
  const html = { '/w/notes/2026/12/': page('a.md'), '/w/notes/2026/': page('b.md') }
  expect(choose({ ...html, '/w/notes/': page('c.md'), '/w/': page('x.txt') })).toBe(
    'file:///w/notes/',
  )
  expect(choose({ ...html, '/w/notes/': page(), '/w/': page('c.md') })).toBe(
    'file:///w/notes/2026/',
  )
})

test('never takes a home folder or a disk, and passes folders it cannot read', () => {
  expect(choose({ '/Users/me/docs/': page('a.md'), '/Users/me/': page('.git', 'b.md') })).toBe(
    'file:///Users/me/docs/',
  )
  expect(choose({ '/C:/Users/me/docs/': page('a.md'), '/C:/Users/me/': page('b.md') })).toBe(
    'file:///C:/Users/me/docs/',
  )
  expect(choose({ '/Users/me/': page('a.md'), '/Users/': page() })).toBe('file:///Users/me/')
  expect(choose({ '/Volumes/USB/notes/': page('a.md'), '/Volumes/USB/': page('b.md') })).toBe(
    'file:///Volumes/USB/notes/',
  )
  expect(choose({ '/r/a/b/': page('a.md'), '/r/a/': null, '/r/': page('.git') })).toBe('file:///r/')
})

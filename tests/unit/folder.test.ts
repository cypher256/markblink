import { expect, test } from 'vitest'
import { arrangeFolder, parseFolder } from '../../src/folder/list'

test('puts folders and Markdown first, with numbers in their order', () => {
  const entry = (name: string, folder = false) => ({ name, href: name, folder })
  const { folders, documents, others } = arrangeFolder([
    entry('10.md'),
    entry('b.png'),
    entry('2.md'),
    entry('notes.md', true),
    entry('README.MD'),
    entry('a', true),
  ])
  const names = (entries: { name: string }[]) => entries.map(({ name }) => name)
  expect(names(folders)).toEqual(['a', 'notes.md'])
  expect(names(documents)).toEqual(['2.md', '10.md', 'README.MD'])
  expect(names(others)).toEqual(['b.png'])
})

test('reads the page that Chrome makes for a folder', () => {
  const html = `<script>addRow("a \\"b\\" #1.md","a%20%22b%22%20%231.md",0,4,"4 B",1,"x");</script>
<script>addRow("sub","sub",1,0,"",1,"x");</script>
<script>addRow(".git",".git",1,0,"",1,"x");</script>`
  expect(parseFolder(html, 'file:///docs/x.md')).toEqual([
    {
      name: 'a "b" #1.md',
      href: 'file:///docs/a%20%22b%22%20%231.md',
      folder: false,
      size: 4,
      time: 1000,
      stamp: '4 1',
    },
    { name: 'sub', href: 'file:///docs/sub/', folder: true },
  ])
})

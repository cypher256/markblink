// Puts the built extension into one zip file for the store, and prints its checksum.
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { zip } from './zip.mjs'

const { version } = JSON.parse(await readFile('dist/manifest.json', 'utf8'))
const entries = await readdir('dist', { recursive: true, withFileTypes: true })
const files = await Promise.all(
  entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map(async (entry) => {
      const path = join(entry.parentPath, entry.name)
      return { name: relative('dist', path).split(sep).join('/'), data: await readFile(path) }
    }),
)

const name = `markblink-${version}.zip`
const file = zip(files)
const checksum = `${createHash('sha256').update(file).digest('hex')}  ${name}\n`
await mkdir('release', { recursive: true })
await writeFile(join('release', name), file)
await writeFile(join('release', `${name}.sha256`), checksum)
process.stdout.write(checksum)

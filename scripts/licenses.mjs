import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

/** Finds the packages whose code is in the extension, from what esbuild read. */
export function bundledPackages(metafiles) {
  const folders = new Set()
  for (const { outputs } of metafiles) {
    for (const { inputs } of Object.values(outputs)) {
      for (const [path, { bytesInOutput }] of Object.entries(inputs)) {
        const folder = /^.*node_modules\/(?:@[^/]+\/)?[^/]+/.exec(path)?.[0]
        if (folder && bytesInOutput > 0) folders.add(folder)
      }
    }
  }
  return [...folders]
}

/** Writes down the license of every package, as their licenses ask for. */
export async function licenseList(folders) {
  const packages = await Promise.all(
    folders.map(async (folder) => {
      const { name, version, license, repository } = JSON.parse(
        await readFile(join(folder, 'package.json'), 'utf8'),
      )
      if (!license) throw new Error(`${name} does not say its license`)
      const file = await findFile(folder, /^(?:licen[cs]e|copying)/i)
      const text = file ? await readFile(join(folder, file), 'utf8') : await parentLicense(folder)
      if (!/copyright/i.test(text)) throw new Error(`No license text in ${folder}`)
      const url = typeof repository === 'string' ? repository : repository?.url
      return { name, version, license, url, text }
    }),
  )
  const seen = new Map(packages.map((entry) => [`${entry.name}@${entry.version}`, entry]))
  return [...seen.values()]
    .sort((a, b) => compare(a.name, b.name) || compare(a.version, b.version))
    .map(({ name, version, license, url, text }) =>
      [`${name} ${version}`, `License: ${license}`, url && `Source: ${url}`, '', text.trim()]
        .filter((line) => line !== undefined)
        .join('\n'),
    )
    .join(`\n\n${'-'.repeat(80)}\n\n`)
}

/** Some packages keep the license only in the repository. Their readme usually has it. */
async function parentLicense(folder) {
  const readme = await findFile(folder, /^readme/i)
  const text = readme ? await readFile(join(folder, readme), 'utf8') : ''
  const section = /^#+\s*licen[cs]e[\s\S]*/im.exec(text)?.[0]
  return section ?? ''
}

/** Folders list their files in a different order on each system, so the names are sorted. */
async function findFile(folder, pattern) {
  return (await readdir(folder)).sort().find((file) => pattern.test(file))
}

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

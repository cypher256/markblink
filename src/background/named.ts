import { findRoot } from '../folder/root'
import { findNamed } from '../folder/wiki'
import { readFolder } from '../source/file'
import { walk } from './walk'

/** Where to stop, in case the project is a whole disk. */
const FOLDERS = 20_000

/** Finds the documents of the project that names in a local document stand for. */
export async function findDocuments(
  url: string,
  names: string[],
): Promise<[name: string, href: string][]> {
  const top = await findRoot(url, (folder) => readFolder(folder).catch(() => null))
  const documents: string[] = []
  await walk(
    top,
    (found) => void documents.push(...found.map(({ href }) => href)),
    (folders) => folders < FOLDERS,
  )
  return findNamed(names, documents, top, url)
}

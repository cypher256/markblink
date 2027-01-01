import { arrangeFolder, type Entry, parseFolder } from '../folder/list'
import { readFolder } from '../source/file'

const AT_ONCE = 16
/** Folders that nobody looks into. */
export const SKIPPED = /\/(?:node_modules|bower_components|__pycache__)\/$/

type Task = () => Promise<void>

/**
 * Looks through a folder and all in it, the nearest first. `visit` gets the documents of each
 * folder, and may answer with more to do. `goOn` is asked before each step, and hears how many
 * folders were read. Answers with that number, too. `miss` hears of each folder without an answer.
 */
export async function walk(
  root: string,
  visit: (documents: Entry[]) => Task[] | void,
  goOn: (folders: number) => boolean,
  miss?: () => void,
): Promise<number> {
  let folders = 0
  const tasks: Task[] = []
  const read = async (folder: string) => {
    folders++
    const html = await readFolder(folder).catch(() => null)
    if (!html) return miss?.()
    const list = arrangeFolder(parseFolder(html, folder))
    tasks.push(...(visit(list.documents) ?? []))
    for (const { href } of list.folders) if (!SKIPPED.test(href)) tasks.push(() => read(href))
  }
  tasks.push(() => read(root))
  await runAll(tasks, () => goOn(folders))
  return folders
}

/** Runs tasks, several at once, and those that they add. Asks before each whether to go on. */
function runAll(tasks: Task[], goOn: () => boolean): Promise<void> {
  let next = 0
  let running = 0
  return new Promise((resolve) => {
    const step = () => {
      while (running < AT_ONCE && next < tasks.length && goOn()) {
        running++
        // One that cannot be read must not stop the others.
        void tasks[next++]!()
          .catch(() => {})
          .finally(() => {
            running--
            step()
          })
      }
      if (running === 0) resolve()
    }
    step()
  })
}

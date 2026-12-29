import { decode } from './decode'

/** The home folder of macOS, Linux and Windows. */
const HOME = /^\/(?:[a-z]:\/)?(?:users|home)\/[^/]+(?=\/|$)/i

export interface Step {
  name: string
  /** The address of the folder, or of the file at the end. */
  url: string
}

/**
 * The folders on the way to a local file, and the file. The home folder is `~`, so that a picture
 * of the screen does not show the name of the reader.
 */
export function stepsTo(address: string): Step[] {
  // A shared folder on Windows has the name of its server in front.
  const { host, pathname } = new URL(address)
  const home = host ? undefined : HOME.exec(pathname)?.[0]
  const start = `file://${host}${home ?? ''}`
  const steps: Step[] = home ? [{ name: '~', url: `${start}/` }] : []
  const parts = pathname
    .slice(home?.length ?? 0)
    .split('/')
    .filter(Boolean)
  parts.forEach((part, i) => {
    const end = i < parts.length - 1 || pathname.endsWith('/') ? '/' : ''
    steps.push({ name: decode(part), url: `${start}/${parts.slice(0, i + 1).join('/')}${end}` })
  })
  return steps.length > 0 ? steps : [{ name: '/', url: `${start}/` }]
}

export function pathOf(address: string): string {
  const { host } = new URL(address)
  const steps = stepsTo(address).map(({ name }) => name)
  const start = host ? `//${host}/` : steps[0] === '~' || steps[0] === '/' ? '' : '/'
  return start + steps.join('/')
}

/** Whether the site has put the page in a sandbox, as GitHub does with raw files. */
export const isSandboxed = (): boolean => origin === 'null' && location.protocol !== 'file:'

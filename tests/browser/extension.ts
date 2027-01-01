import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  test as base,
  chromium,
  expect,
  type BrowserContext,
  type Page,
  type Worker,
} from '@playwright/test'

export { expect }

interface Options {
  /**
   * Chrome's question about access to a site cannot be answered in a test. With this on, the test
   * build asks for all sites up front, and `settings` holds that access back until it is allowed.
   */
  siteAccess: boolean
}

interface Fixtures {
  /** A browser with the extension, allowed to read local files. */
  context: BrowserContext
  settings: ExtensionSettings
  /** Where Chrome puts the files that a page saves. */
  downloads: string
  /** Writes a file to a temporary folder and returns its address. */
  file: (name: string, content: string | Uint8Array) => Promise<string>
  /** Serves pages with the given headers and returns the address of the site. */
  site: (pages: Record<string, SitePage>) => Promise<string>
}

interface SitePage {
  type: string
  body: string
  headers?: Record<string, string>
}

/** The switches a user has on Chrome's own extensions page. */
export class ExtensionSettings {
  constructor(
    readonly id: string,
    private readonly page: Page,
  ) {}

  /** Turns the switch over. Chrome then reloads the extension, and answers before it has. */
  async allowFiles(fileAccess: boolean): Promise<void> {
    const newest = () => this.page.context().serviceWorkers().at(-1)
    const before = newest()
    await this.page.evaluate(
      async ([extensionId, fileAccess]) => {
        const { developerPrivate } = chrome as any
        const loaded = new Promise<void>((resolve) =>
          developerPrivate.onItemStateChanged.addListener(function listen(change: any) {
            if (change.item_id !== extensionId || change.event_type !== 'LOADED') return
            developerPrivate.onItemStateChanged.removeListener(listen)
            resolve()
          }),
        )
        await developerPrivate.updateExtensionConfiguration({ extensionId, fileAccess })
        await loaded
      },
      [this.id, fileAccess] as const,
    )
    // The one from before may still be there, and would not hear of anything any more.
    await expect.poll(() => newest() !== undefined && newest() !== before).toBe(true)
  }

  /** Starts the extension again, which is what an update does. */
  reload(): Promise<void> {
    return this.call('reload', this.id)
  }

  holdBackSites(): Promise<void> {
    return this.call('updateExtensionConfiguration', {
      extensionId: this.id,
      hostAccess: 'ON_SPECIFIC_SITES',
    })
  }

  allowSite(origin: string): Promise<void> {
    return this.call('addHostPermission', this.id, `${origin}/*`)
  }

  removeSite(origin: string): Promise<void> {
    return this.call('removeHostPermission', this.id, `${origin}/*`)
  }

  private async call(method: string, ...args: unknown[]): Promise<void> {
    await this.page.evaluate(
      ([method, args]) => (chrome as any).developerPrivate[method as string](...(args as [])),
      [method, args] as const,
    )
  }
}

async function temporaryFolder(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'markblink-'))
}

/** The background of the extension. Chrome stops it when it has nothing to do, and starts it again. */
export const background = async (context: BrowserContext): Promise<Worker> =>
  context.serviceWorkers().at(-1) ?? context.waitForEvent('serviceworker')

/**
 * Listens for what a page tells the extension. Call what it gives after the page has a reason to,
 * to wait until the extension has heard of it.
 */
export async function hear(context: BrowserContext, request: string): Promise<() => Promise<void>> {
  const worker = await background(context)
  await worker.evaluate((request) => {
    const heard = new Promise<void>((resolve) => {
      chrome.runtime.onMessage.addListener(function listen(message) {
        if (message.request !== request) return
        chrome.runtime.onMessage.removeListener(listen)
        // The extension has begun to read its settings, and this waits behind that.
        void chrome.storage.sync.get(null).then(() => resolve())
      })
    })
    Object.assign(globalThis, { heard })
  }, request)
  return () => worker.evaluate(() => (globalThis as any).heard)
}

/** What is in the files that pages have saved so far. */
export async function readDownloads(folder: string): Promise<string[]> {
  // Chrome gives a file another name when it is complete.
  const names = (await readdir(folder)).filter((name) => !name.includes('crdownload'))
  return Promise.all(names.map((name) => readFile(join(folder, name), 'utf8')))
}

async function buildWithSiteAccess(): Promise<string> {
  const folder = await temporaryFolder()
  await cp('dist', folder, { recursive: true })
  const path = join(folder, 'manifest.json')
  const manifest = JSON.parse(await readFile(path, 'utf8'))
  manifest.host_permissions.push(...manifest.optional_host_permissions)
  delete manifest.optional_host_permissions
  await writeFile(path, JSON.stringify(manifest))
  return folder
}

/** Opens the popup with the toolbar button, as a user does, and gives access to its page. */
export async function openPopup(context: BrowserContext, page: Page, extensionId: string) {
  await page.bringToFront()
  const browser = await context.browser()!.newBrowserCDPSession()
  const send = browser.send.bind(browser) as (method: string, params?: object) => Promise<any>
  const { targetInfos: tabs } = await send('Target.getTargets', { filter: [{ type: 'tab' }] })
  const { targetId } = tabs.find(({ url }: { url: string }) => url === page.url())
  await send('Extensions.triggerAction', { id: extensionId, targetId })

  const isPopup = ({ url }: { url: string }) => url.endsWith('/popup.html')
  let popup: { targetId: string } | undefined
  await expect
    .poll(async () => (popup = (await send('Target.getTargets')).targetInfos.find(isPopup)))
    .toBeDefined()
  const { sessionId } = await send('Target.attachToTarget', {
    targetId: popup!.targetId,
    flatten: false,
  })

  const evaluate = (expression: string) =>
    new Promise<unknown>((resolve, reject) => {
      browser.once('Target.receivedMessageFromTarget', ({ message }) =>
        resolve(JSON.parse(message).result?.result?.value),
      )
      const params = { expression, returnByValue: true, userGesture: true }
      const message = JSON.stringify({ id: 1, method: 'Runtime.evaluate', params })
      send('Target.sendMessageToTarget', { sessionId, message }).catch(reject)
    })

  return {
    buttonCount: () => evaluate(`document.querySelectorAll('main button').length`),
    text: () => evaluate(`document.body.querySelector('section').innerText`),
    turnRecentOn: () => evaluate(`document.querySelector('section input').click()`),
    clickButton: (index: number) =>
      evaluate(`document.querySelectorAll('main button')[${index}].click()`),
  }
}

export const test = base.extend<Fixtures & Options>({
  siteAccess: [false, { option: true }],

  downloads: async ({}, use) => {
    const folder = await temporaryFolder()
    await use(folder)
    await rm(folder, { recursive: true, force: true })
  },

  context: async ({ siteAccess, downloads }, use) => {
    const profile = await temporaryFolder()
    const extension = siteAccess ? await buildWithSiteAccess() : resolve('dist')
    const context = await chromium.launchPersistentContext(profile, {
      // Set this to test with Edge, or another Chrome for Testing than the one Playwright installs.
      executablePath: process.env.MARKBLINK_CHROME || undefined,
      headless: false,
      // As readers have it. Edge on a Mac draws nothing without it, and Linux may not allow it.
      chromiumSandbox: process.platform !== 'linux',
      downloadsPath: downloads,
      args: [
        '--headless=new',
        `--disable-extensions-except=${extension}`,
        `--load-extension=${extension}`,
      ],
    })
    // While Chrome starts, nobody hears yet what a page says that is leaving. No reader is so fast.
    await (await background(context)).evaluate(() => chrome.storage.sync.get(null))
    await use(context)
    await context.close()
    await rm(profile, { recursive: true, force: true })
    if (siteAccess) await rm(extension, { recursive: true, force: true })
  },

  settings: async ({ context }, use) => {
    const worker = await background(context)
    const page = await context.newPage()
    await page.goto('chrome://extensions/')
    // Without developer mode, any change here turns an unpacked extension off.
    await page.evaluate(() =>
      (chrome as any).developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }),
    )
    await use(new ExtensionSettings(new URL(worker.url()).host, page))
  },

  file: async ({}, use) => {
    const folder = await temporaryFolder()
    await use(async (name, content) => {
      const path = join(folder, name)
      await writeFile(path, content)
      return pathToFileURL(path).href
    })
    await rm(folder, { recursive: true, force: true })
  },

  site: async ({}, use) => {
    const servers: Server[] = []
    await use(async (pages) => {
      const server = createServer((request, response) => {
        const page = pages[new URL(request.url ?? '/', 'http://localhost').pathname]
        response.writeHead(page ? 200 : 404, {
          'content-type': page?.type ?? 'text/plain',
          ...page?.headers,
        })
        response.end(page?.body)
      })
      servers.push(server)
      await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
      return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
    })
    for (const server of servers) server.close()
  },
})

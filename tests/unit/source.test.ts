import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('finds a change in the second in which the file was read, however late it looks', async () => {
  const saved = new Date(2027, 0, 1, 12)
  vi.useFakeTimers({ now: saved })
  let inFile = 'old'
  const page = { hidden: false, characterSet: 'UTF-8', addEventListener: vi.fn() }
  vi.stubGlobal('location', { protocol: 'file:' })
  vi.stubGlobal('document', page)
  vi.stubGlobal('window', globalThis)
  const sendMessage = async ({ request }: { request: string }) =>
    request === 'read' ? inFile : saved.toUTCString()
  vi.stubGlobal('chrome', { runtime: { sendMessage } })

  const { watchSource } = await import('../../src/source/source')
  const [changed, looked] = [vi.fn(), vi.fn()]
  watchSource('old', { shown: async () => {}, changed, looked })
  await vi.waitFor(() => expect(looked).toHaveBeenCalled())
  const come = page.addEventListener.mock.calls[0]![1] as () => Promise<void>

  // The reader is in another tab while the file is saved again.
  page.hidden = true
  inFile = 'new'
  vi.setSystemTime(saved.getTime() + 60_000)
  page.hidden = false
  await come()
  expect(changed).toHaveBeenCalledExactlyOnceWith('new', saved.toUTCString())
})

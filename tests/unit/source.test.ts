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

test('waits for the text when the file is empty for a moment, also in the same second', async () => {
  const saved = new Date(2027, 0, 1, 12)
  vi.useFakeTimers({ now: saved })
  let inFile = 'old'
  vi.stubGlobal('location', { protocol: 'file:' })
  vi.stubGlobal('document', { hidden: false, characterSet: 'UTF-8', addEventListener: vi.fn() })
  vi.stubGlobal('window', globalThis)
  const sendMessage = async ({ request }: { request: string }) =>
    request === 'read' ? inFile : saved.toUTCString()
  vi.stubGlobal('chrome', { runtime: { sendMessage } })

  const { watchSource } = await import('../../src/source/source')
  const changed = vi.fn()
  const looked = vi.fn()
  watchSource('old', { shown: async () => {}, changed, looked })
  await vi.waitFor(() => expect(looked).toHaveBeenCalled())

  // An editor or an AI empties the file before it writes the next text.
  inFile = ''
  await vi.advanceTimersToNextTimerAsync()
  expect(changed).not.toHaveBeenCalled()
  inFile = 'new'
  await vi.advanceTimersToNextTimerAsync()
  expect(changed).toHaveBeenCalledExactlyOnceWith('new', saved.toUTCString())

  // It stays empty.
  inFile = ''
  await vi.advanceTimersToNextTimerAsync()
  await vi.advanceTimersToNextTimerAsync()
  expect(changed).toHaveBeenLastCalledWith('', saved.toUTCString())
})

test('reads the file again only when Chrome may have taken its letters for others', async () => {
  const sendMessage = vi.fn(async () => 'from the file')
  vi.stubGlobal('location', { protocol: 'file:' })
  vi.stubGlobal('chrome', { runtime: { sendMessage } })
  const show = (textContent: string) =>
    vi.stubGlobal('document', {
      characterSet: 'windows-1252',
      querySelector: () => ({ textContent }),
    })
  const { readSource } = await import('../../src/source/source')

  show('# Plain\n\n\tText ~')
  expect(await readSource()).toBe('# Plain\n\n\tText ~')
  expect(sendMessage).not.toHaveBeenCalled()

  // Two bytes of UTF-8 as two letters, and the sign that begins Japanese in an older encoding.
  for (const text of ['cafÃ©', 'a\x1b$B']) {
    show(text)
    expect(await readSource()).toBe('from the file')
  }
})

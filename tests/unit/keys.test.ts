import { afterEach, expect, test, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

const on = async (platform: string) => {
  vi.stubGlobal('navigator', { platform })
  return import('../../src/view/keys')
}
const press = (keys: Partial<KeyboardEvent>) =>
  ({
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: true,
    key: 'F',
    code: 'KeyF',
    ...keys,
  }) as KeyboardEvent

test('searches with the keys of editors on each system', async () => {
  const mac = await on('MacIntel')
  expect(mac.nameKeys('F', 'search')).toBe('⇧⌘F')
  expect(mac.isPressed(press({ metaKey: true }), 'F', 'search')).toBe(true)
  expect(mac.isPressed(press({ ctrlKey: true }), 'F', 'search')).toBe(false)
  vi.resetModules()
  const other = await on('Win32')
  expect(other.nameKeys('F', 'search')).toBe('Ctrl+Shift+F')
  expect(other.isPressed(press({ ctrlKey: true }), 'F', 'search')).toBe(true)
  // Find in page, full screen and the like stay with Chrome.
  for (const keys of [
    { metaKey: true },
    { ctrlKey: true, shiftKey: false },
    { ctrlKey: true, altKey: true },
    { altKey: true },
  ])
    expect(other.isPressed(press(keys), 'F', 'search')).toBe(false)
})

test('knows the letter on any keyboard', async () => {
  const { isPressed } = await on('MacIntel')
  // Alt writes another letter on a Mac, a Russian keyboard has none, and Dvorak has it elsewhere.
  expect(isPressed(press({ altKey: true, key: 'Ï' }), 'F')).toBe(true)
  expect(isPressed(press({ metaKey: true, key: 'А' }), 'F', 'search')).toBe(true)
  expect(isPressed(press({ metaKey: true, key: 'f', code: 'KeyY' }), 'F', 'search')).toBe(true)
  expect(isPressed(press({ metaKey: true, key: 'u', code: 'KeyF' }), 'F', 'search')).toBe(false)
})

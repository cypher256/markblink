import { expect, test } from 'vitest'
import { decode, readFile } from '../../src/source/file'

test('decodes UTF-8, and other encodings as told', () => {
  expect(decode(new TextEncoder().encode('\ufeff日本語 —').buffer, 'windows-1252')).toBe('日本語 —')
  expect(decode(new Uint8Array([0x93, 0xfa, 0x96, 0x7b]).buffer, 'Shift_JIS')).toBe('日本')
})

test('reads nothing but local files', async () => {
  await expect(readFile('https://example.com/a.md', 'utf-8')).rejects.toThrow()
})

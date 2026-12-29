import { button } from '../../view/button'
import { type Feature, findAll } from '../feature'

export const copyButton: Feature = {
  name: 'copy-button',
  enhance(blocks) {
    for (const frame of findAll(blocks, '.code-frame')) {
      const copy = button('copy', 'copyCode', async () => {
        await copyText(frame.querySelector('code')!.textContent.replace(/\n$/, ''))
        copy.dataset.done = ''
        setTimeout(() => delete copy.dataset.done, 1500)
      })
      frame.append(copy)
    }
  },
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // Pages without a secure connection, or in a sandbox, have no clipboard of their own.
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    document.body.append(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  }
}

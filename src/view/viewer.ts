import './viewer.css'
import { request } from '../messages'
import { readSource, watchSource } from '../source/source'
import { hidePage, showPage } from './curtain'
import { createView } from './document-view'
import { goToPlace, hasPlace, rememberPlace } from './place'

const state = globalThis as typeof globalThis & { markblinkStarted?: true }

async function start(): Promise<void> {
  hidePage()
  try {
    const [view] = await Promise.all([createView(), pageLoaded()])
    const text = await readSource()
    // A place further down must exist before the page can go there.
    await view.open(text, hasPlace() ? undefined : showPage)
    showPage()
    await goToPlace(view.article)
    rememberPlace(view.article)
    void request('opened', { title: document.title })
    watchSource(text, {
      changed: (text) => view.change(text),
      paused: () => view.pause(),
    })
  } finally {
    showPage()
  }
}

async function pageLoaded(): Promise<void> {
  if (document.readyState !== 'loading') return
  await new Promise((resolve) =>
    document.addEventListener('DOMContentLoaded', resolve, { once: true }),
  )
}

if (!state.markblinkStarted && document.contentType !== 'text/html') {
  state.markblinkStarted = true
  start().catch(console.error)
}

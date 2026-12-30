import './viewer.css'
import { request } from '../messages'
import { readSource, watchSource } from '../source/source'
import { hidePage, showPage } from './curtain'
import { createView, shownFile } from './document-view'
import { takeGoal } from './goal'
import { goToPlace, hasPlace, rememberPlace } from './place'

const state = globalThis as typeof globalThis & { markblinkStarted?: true }

async function start(): Promise<void> {
  hidePage()
  try {
    const [view] = await Promise.all([createView(), pageLoaded()])
    const text = await readSource()
    const goal = takeGoal()
    // A place further down must exist before the page can go there.
    await view.open(text, goal || hasPlace() || shownFile() ? undefined : showPage)
    view.followHistory()
    showPage()
    if (!shownFile()) await goToPlace(view.article)
    if (goal) await view.reach(goal)
    rememberPlace(view.article)
    void request('opened', { title: view.article.dataset.title! })
    watchSource(text, {
      shown: () => view.compare(),
      changed: (text, modified) => view.change(text, modified),
      looked: (modified, isSame) => view.look(modified, isSame),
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

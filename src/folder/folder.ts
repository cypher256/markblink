import '../view/viewer.css'
import { buildCrumbs } from '../view/crumbs'
import { stepsTo } from '../view/location'
import { applyLook } from '../view/look'
import { readSaved } from '../view/saved'
import { arrangeFolder, buildFileList, type Entry } from './list'

/** The rows of the list that Chrome makes for a local folder. */
function readEntries(): Entry[] {
  return [...document.querySelectorAll<HTMLAnchorElement>('#tbody tr td:first-child a.icon')].map(
    (link) => ({
      name: link.textContent.replace(/\/$/, ''),
      href: link.href,
      folder: link.classList.contains('dir'),
    }),
  )
}

/** Shows folders and Markdown first. The other files are one click away. */
function showFolder(): void {
  const { folders, documents, others } = arrangeFolder(readEntries())
  const article = document.createElement('article')
  article.className = 'markblink'

  const title = document.createElement('h1')
  title.textContent = stepsTo(location.href).at(-1)!.name
  article.append(title)
  article.append(buildFileList([...folders, ...documents]))
  if (others.length > 0) {
    const details = document.createElement('details')
    const summary = document.createElement('summary')
    summary.textContent = chrome.i18n.getMessage('otherFiles', String(others.length))
    details.append(summary, buildFileList(others))
    article.append(details)
  }
  document.title = title.textContent
  document.body.replaceChildren(buildCrumbs(location.href), article)
}

// Chrome's own list, and not a page that happens to have such an address.
if (document.getElementById('tbody') && document.getElementById('parentDirLinkBox')) {
  void readSaved().then(({ settings, found }) => applyLook({ ...settings, ...found.layout }))
  showFolder()
}

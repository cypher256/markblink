/** Tells the reader something for a few seconds, without taking them away from the text. */
export function showNotice(message: string): void {
  const notice = document.createElement('p')
  notice.className = 'notice ui'
  // Screen readers announce an alert as soon as it appears.
  notice.role = 'alert'
  notice.textContent = chrome.i18n.getMessage(message)
  document.body.append(notice)
  setTimeout(() => notice.remove(), 6000)
}

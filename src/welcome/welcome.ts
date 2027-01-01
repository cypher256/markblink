import './welcome.css'
import { hasFileAccess, openFileAccessSetting } from '../file-access'

const text = (name: string) => chrome.i18n.getMessage(name)

function add<K extends 'h1' | 'p' | 'button'>(tag: K, name: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  element.textContent = text(name)
  document.querySelector('main')!.append(element)
  return element
}

/** What to look for on the page of Chrome, which has many switches. */
function drawSwitch(): void {
  const picture = document.createElement('div')
  picture.className = 'switch'
  // The step says it in words, and the button before it does the same for the keyboard.
  picture.ariaHidden = 'true'
  picture.addEventListener('click', openFileAccessSetting)
  const [off, on] = [document.createElement('span'), document.createElement('span')]
  on.className = 'on'
  picture.append(text('fileAccessName'), off, '→', on)
  document.querySelector('main')!.append(picture)
}

async function start(): Promise<void> {
  document.documentElement.lang = chrome.i18n.getUILanguage()
  if (await hasFileAccess()) {
    add('h1', 'readyTitle')
    add('p', 'readyHelp')
    return
  }
  add('h1', 'welcomeTitle')
  add('p', 'welcomeHelp')
  add('button', 'fileAccessOpen').addEventListener('click', openFileAccessSetting)
  add('p', 'welcomeStep')
  drawSwitch()
}

start().catch(console.error)

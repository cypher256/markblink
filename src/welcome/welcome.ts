import './welcome.css'
import { hasFileAccess, openFileAccessSetting } from '../file-access'

const text = (name: string) => chrome.i18n.getMessage(name)

function add<K extends 'h1' | 'p' | 'button'>(tag: K, name: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  element.textContent = text(name)
  document.querySelector('main')!.append(element)
  return element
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
  add('p', 'welcomeStep')
  add('button', 'fileAccessOpen').addEventListener('click', openFileAccessSetting)
}

start().catch(console.error)

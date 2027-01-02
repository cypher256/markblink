import './page.css'
import { language, script } from './script'

const find = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const pause = (time: number) => new Promise((resolve) => setTimeout(resolve, time))

const log = find('ol')
const send = find<HTMLButtonElement>('.send')
const viewer = find<HTMLIFrameElement>('iframe')

let text = script.document
let turn = 0

function say(from: 'you' | 'ai' | 'file', words: string): HTMLElement {
  const item = document.createElement('li')
  item.className = from
  item.textContent = words
  log.append(item)
  log.scrollTop = log.scrollHeight
  return item
}

/** What the button would ask for next. */
function offer(): void {
  const next = script.asks[turn]
  send.replaceChildren()
  const action = document.createElement('b')
  action.textContent = next ? script.send : script.again
  send.append(action, next ? ` ${next.ask}` : '')
  send.disabled = false
}

/** Shows the part of the document that is about to change, as a reader would. */
function show(place: string): void {
  const page = viewer.contentDocument!
  const element = page.querySelector(`article ${place}`)
  const top = element ? element.getBoundingClientRect().top + viewer.contentWindow!.scrollY : 0
  viewer.contentWindow!.scrollTo({ top: place === 'h1' ? 0 : top - 160, behavior: 'smooth' })
}

async function ask(): Promise<void> {
  const next = script.asks[turn]
  if (!next) return start()
  turn += 1
  send.disabled = true
  say('you', next.ask)
  await pause(500)
  const work = say('file', script.working)
  show(next.place)
  for (const edits of next.saves) {
    await pause(1100)
    for (const [from, to] of edits) text = text.replace(from, to)
    viewer.contentWindow!.postMessage({ save: text }, origin)
  }
  await pause(700)
  work.textContent = script.saved
  work.classList.add('done')
  say('ai', next.answer)
  if (turn === script.asks.length) {
    say('ai', script.compare)
    // The buttons at the top of the page come back when the reader goes up a little.
    viewer.contentWindow!.scrollBy({ top: -80, behavior: 'smooth' })
  }
  offer()
}

function start(): void {
  text = script.document
  turn = 0
  log.replaceChildren()
  viewer.src = `document.html?lang=${language}`
  send.disabled = true
}

document.documentElement.lang = language
document.title = `${script.title} - Markblink`
find('.install').textContent = script.install
find('h1').textContent = script.title
find('.lead').textContent = script.lead
find('.note').textContent = script.note
find('.chat h2').textContent = script.chat
find('.viewer h2 span').textContent = `Markblink (${script.app}) – ${script.file}`
send.addEventListener('click', () => void ask())
viewer.addEventListener('load', offer)
start()

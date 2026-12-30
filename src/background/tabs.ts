const PREFIX = 'tab:'
/** More than anybody goes back to. The numbers of tabs only go up. */
const LIMIT = 100

const prefixOf = (tab: number) => `${PREFIX}${tab}:`

/** Until Chrome closes. Each has a place of its own, so that nothing has to wait for the rest. */
export async function keepForTab(tab: number, key: string, text: string | null): Promise<void> {
  const place = prefixOf(tab) + key
  if (text === null) await chrome.storage.session.remove(place)
  else await chrome.storage.session.set({ [place]: text })
}

export async function recallTab(tab: number): Promise<Record<string, string>> {
  const all = Object.entries(await chrome.storage.session.get<Record<string, string>>(null))
  const tabs = Map.groupBy(
    all.filter(([place]) => place.startsWith(PREFIX)),
    ([place]) => Number(place.split(':', 2)[1]),
  )
  const old = [...tabs.keys()].sort((a, b) => b - a).slice(LIMIT)
  const places = old.flatMap((one) => tabs.get(one)!.map(([place]) => place))
  if (places.length > 0) await chrome.storage.session.remove(places)
  const own = tabs.get(tab) ?? []
  return Object.fromEntries(own.map(([place, text]) => [place.slice(prefixOf(tab).length), text]))
}

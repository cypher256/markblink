/** The time of day, and the day when it is not today. */
export function nameTime(time: number): string {
  const isToday = new Date(time).toDateString() === new Date().toDateString()
  // The language of the messages around it.
  const language = chrome.i18n.getMessage('@@ui_locale').replace('_', '-')
  return new Intl.DateTimeFormat(language, {
    ...(isToday ? {} : { month: 'numeric', day: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
  }).format(time)
}

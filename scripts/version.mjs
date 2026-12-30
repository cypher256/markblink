/** The version of a moment: year, month and day, hour and minute. Chrome allows no zeros in front. */
export const nameVersion = (time) =>
  [
    time.getFullYear(),
    (time.getMonth() + 1) * 100 + time.getDate(),
    time.getHours() * 100 + time.getMinutes(),
  ].join('.')

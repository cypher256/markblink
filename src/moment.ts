/** Times of files have whole seconds, and one may change again in the second it was read. */
export const isAfter = (time: number, moment: number): boolean => time > moment - 1000

/**
 * The moment from which on a change to a file is new for somebody who has just read it. The file may
 * have been written in this second, or on a computer whose clock is ahead.
 */
export const readNow = (changedAt: number): number => Math.max(Date.now(), (changedAt || 0) + 1000)

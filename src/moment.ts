/** Times of files have whole seconds, and one may change again in the second it was read. */
export const isAfter = (time: number, moment: number): boolean => time > moment - 1000

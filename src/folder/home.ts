/** Home folders and disks hold much more than one project. */
const HOMES = String.raw`(?:users|home)(?:\/[^/]+)?`
const DISKS = String.raw`(?:volumes|mnt)(?:\/[^/]+)?|(?:run\/)?media(?:\/[^/]+){0,2}`
const TOO_HIGH = new RegExp(String.raw`^file:\/\/\/(?:[a-z]:\/)?(?:(?:${HOMES}|${DISKS})\/)?$`, 'i')
export const isTooHigh = (url: string) => TOO_HIGH.test(url)

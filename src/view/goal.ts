import { keepForTab } from '../tab-memory'

/** Where a search leads to in a document. */
export interface Goal {
  href: string
  words: string[]
  /** Tell capital letters from small ones. */
  matchCase?: boolean
  /** The line in the source, counted from 0. Without one, the document opens at its beginning. */
  line?: number
}

const KEY = 'markblink-goal'

/** Leaves the goal for the page that opens next in this tab. */
export function leaveGoal(goal: Goal): void {
  try {
    keepForTab(KEY, JSON.stringify(goal))
  } catch {
    // The document then opens at its beginning.
  }
}

/** The goal that was left for this page, once. */
export function takeGoal(): Goal | undefined {
  try {
    const left = sessionStorage.getItem(KEY)
    if (left === null) return undefined
    keepForTab(KEY, null)
    const goal = JSON.parse(left) as Goal | null
    const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
    if (goal?.href === location.href && navigation?.type === 'navigate') return goal
  } catch {
    // Pages in a sandbox have no storage.
  }
  return undefined
}

import type { TypeStats } from '../types'
import { TOTAL_KEY } from './statsKeys'

/** Numeric stats columns and the value each sorts by; the title/date column is not sortable. */
export const STATS_SORT_VALUES = {
  attempts: (row: TypeStats) => row.attempts,
  firstTryRate: (row: TypeStats) => row.firstTryRate,
  questions: (row: TypeStats) => row.questions.firstTryRate,
  medianActiveMs: (row: TypeStats) => row.medianActiveMs,
  avgTries: (row: TypeStats) => row.avgTries,
  hintRate: (row: TypeStats) => row.hintRate,
  teacherRate: (row: TypeStats) => row.teacherRate,
  translationRate: (row: TypeStats) => row.translationRate,
  skipped: (row: TypeStats) => row.skipped
} satisfies Record<string, (row: TypeStats) => number | null>

export type StatsSortKey = keyof typeof STATS_SORT_VALUES

/**
 * Sorts stats rows by one numeric column. The summary row (`TOTAL_KEY`) stays last and empty values
 * (shown as "-") go last in both directions; ties keep their original order.
 */
export function sortStatsRows(rows: TypeStats[], key: StatsSortKey, desc: boolean): TypeStats[] {
  const value = STATS_SORT_VALUES[key]
  const body = rows.filter(row => row.typeKey !== TOTAL_KEY)
  const summary = rows.filter(row => row.typeKey === TOTAL_KEY)
  const sorted = [...body].sort((a, b) => {
    const left = value(a)
    const right = value(b)
    if (left === null || right === null) {
      return left === right ? 0 : left === null ? 1 : -1
    }
    return desc ? right - left : left - right
  })
  return [...sorted, ...summary]
}

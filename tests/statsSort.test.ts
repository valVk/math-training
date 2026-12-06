import { describe, expect, it } from 'vitest'
import type { TypeStats } from '../shared/types'
import { sortStatsRows } from '../shared/utils/statsSort'
import { TOTAL_KEY } from '../shared/utils/statsKeys'

function stats(typeKey: string, attempts: number, medianActiveMs: number | null, questionRate: number | null): TypeStats {
  return {
    typeKey,
    attempts,
    solved: 0,
    skipped: 0,
    revealed: 0,
    firstTryRate: null,
    questions: { questions: 0, firstTryRate: questionRate, laterRate: null, revealedRate: null, unansweredRate: null },
    byPosition: [],
    medianActiveMs,
    avgTries: null,
    hintRate: null,
    teacherRate: null,
    translationRate: null
  }
}

const rows = [stats('a', 3, 5000, 0.5), stats('b', 8, null, 0.9), stats('c', 1, 9000, null), stats(TOTAL_KEY, 12, 6000, 0.7)]
const keys = (sorted: TypeStats[]) => sorted.map(row => row.typeKey)

describe('sortStatsRows', () => {
  it('sorts by a numeric column in both directions and keeps the total last', () => {
    expect(keys(sortStatsRows(rows, 'attempts', true))).toEqual(['b', 'a', 'c', TOTAL_KEY])
    expect(keys(sortStatsRows(rows, 'attempts', false))).toEqual(['c', 'a', 'b', TOTAL_KEY])
  })

  it('puts empty values last in both directions', () => {
    expect(keys(sortStatsRows(rows, 'medianActiveMs', true))).toEqual(['c', 'a', 'b', TOTAL_KEY])
    expect(keys(sortStatsRows(rows, 'medianActiveMs', false))).toEqual(['a', 'c', 'b', TOTAL_KEY])
  })

  it('sorts the question column by its first-try share', () => {
    expect(keys(sortStatsRows(rows, 'questions', true))).toEqual(['b', 'a', 'c', TOTAL_KEY])
  })
})

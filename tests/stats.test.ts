import { describe, expect, it } from 'vitest'
import { computeTotalStats, computeTypeStats, type StatsAttemptRow } from '../server/utils/stats'

function row(partial: Partial<StatsAttemptRow> & { answers: object[] }): StatsAttemptRow {
  return {
    type_key: 't',
    status: 'solved',
    active_ms: 10000,
    hint_used: 0,
    translation_opened: 0,
    teacher_used: 0,
    ...partial,
    answers: JSON.stringify(partial.answers)
  }
}

const solvedFirstTry = { tries: 1, wrongValues: [], solvedAtMs: 5000, revealed: false }
const solvedSecondTry = { tries: 2, wrongValues: [10], solvedAtMs: 8000, revealed: false }

describe('computeTypeStats', () => {
  it('aggregates rates, medians and tries', () => {
    const [stats] = computeTypeStats(['t'], [
      row({ answers: [solvedFirstTry, solvedFirstTry], active_ms: 10000 }),
      row({ answers: [solvedSecondTry], active_ms: 30000, translation_opened: 1 }),
      row({ answers: [{ tries: 0, wrongValues: [], solvedAtMs: null, revealed: false }], status: 'skipped' }),
      row({ answers: [solvedFirstTry], status: 'open' })
    ])
    expect(stats).toMatchObject({
      attempts: 3,
      solved: 2,
      skipped: 1,
      firstTryRate: 1 / 3,
      medianActiveMs: 20000,
      avgTries: 4 / 3,
      translationRate: 1 / 3
    })
  })

  it('returns nulls for types without attempts', () => {
    const [stats] = computeTypeStats(['empty'], [])
    expect(stats).toMatchObject({ attempts: 0, firstTryRate: null, medianActiveMs: null })
  })

  it('totals all topics together', () => {
    const total = computeTotalStats([
      row({ type_key: 'a', answers: [solvedFirstTry], active_ms: 10000 }),
      row({ type_key: 'b', answers: [solvedSecondTry], active_ms: 30000 }),
      row({ type_key: 'b', answers: [solvedFirstTry], status: 'skipped' })
    ])
    expect(total).toMatchObject({ typeKey: 'total', attempts: 3, solved: 2, skipped: 1, medianActiveMs: 20000 })
  })

  it('rates every question separately, skipped questions as unanswered', () => {
    const unanswered = { tries: 0, wrongValues: [], solvedAtMs: null, revealed: false }
    const revealed = { tries: 3, wrongValues: [1, 2, 3], solvedAtMs: null, revealed: true }
    const [stats] = computeTypeStats(['t'], [
      row({ answers: [solvedFirstTry, solvedFirstTry, solvedSecondTry] }),
      row({ answers: [solvedFirstTry, revealed], status: 'revealed' }),
      row({ answers: [solvedSecondTry, unanswered], status: 'skipped' })
    ])
    expect(stats!.questions).toEqual({ questions: 7, firstTryRate: 3 / 7, laterRate: 2 / 7, revealedRate: 1 / 7, unansweredRate: 1 / 7 })
    expect(stats!.byPosition.map(position => position.questions)).toEqual([3, 3, 1])
    expect(stats!.byPosition[0]!.firstTryRate).toBe(2 / 3)
    expect(stats!.byPosition[1]).toMatchObject({ firstTryRate: 1 / 3, revealedRate: 1 / 3, unansweredRate: 1 / 3 })
    // No problem had every question right on the first try, although 3 of 7 questions were.
    expect(stats!.firstTryRate).toBe(0)
  })
})

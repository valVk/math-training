import { describe, expect, it } from 'vitest'
import type { AnswerProgress } from '../shared/types'
import { markTypo, unmarkTypo } from '../shared/utils/typos'
import { computeTypeStats } from '../server/utils/stats'

/** Typed 30 (a typo of 31), then the right 31. */
function slippedOnce(): AnswerProgress {
  return { tries: 2, wrongValues: [30], solvedAtMs: 5000, revealed: false }
}

describe('markTypo', () => {
  it('moves the number to typos and stops counting it as a try', () => {
    const item = slippedOnce()
    expect(markTypo(item, 0, 30)).toBe(true)
    expect(item).toMatchObject({ tries: 1, wrongValues: [], typos: [30] })
  })

  it('refuses when the number at that position is different', () => {
    const item = slippedOnce()
    expect(markTypo(item, 0, 29)).toBe(false)
    expect(item).toMatchObject({ tries: 2, wrongValues: [30] })
  })

  it('is undone by unmarkTypo', () => {
    const item = slippedOnce()
    markTypo(item, 0, 30)
    expect(unmarkTypo(item, 0, 30)).toBe(true)
    expect(item).toMatchObject({ tries: 2, wrongValues: [30], typos: [] })
  })

  it('turns an answer right after a typo into a first-try answer in the stats', () => {
    const item = slippedOnce()
    const row = (answers: AnswerProgress[]) => ({
      type_key: 't', status: 'solved' as const, active_ms: 5000, answers: JSON.stringify(answers),
      hint_used: 0, translation_opened: 0, teacher_used: 0
    })
    expect(computeTypeStats(['t'], [row([item])])[0]!.questions.firstTryRate).toBe(0)
    markTypo(item, 0, 30)
    expect(computeTypeStats(['t'], [row([item])])[0]!.questions.firstTryRate).toBe(1)
  })
})

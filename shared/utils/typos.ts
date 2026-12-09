import type { AnswerProgress } from '../types'

/**
 * A parent marks a wrong number as a typo: it moves from `wrongValues` to `typos` and stops counting
 * as a try, so an answer right right after a typo counts as right on the first try. `index` points
 * into `wrongValues`, `value` must match it (guards against a list that changed meanwhile).
 * Returns false when nothing matched.
 */
export function markTypo(item: AnswerProgress, index: number, value: number): boolean {
  if (item.wrongValues[index] !== value) {
    return false
  }
  item.wrongValues.splice(index, 1)
  item.typos = [...(item.typos ?? []), value]
  item.tries = Math.max(0, item.tries - 1)
  return true
}

/** Undoes `markTypo`; `index` points into `typos`. */
export function unmarkTypo(item: AnswerProgress, index: number, value: number): boolean {
  if (item.typos?.[index] !== value) {
    return false
  }
  item.typos.splice(index, 1)
  item.wrongValues.push(value)
  item.tries += 1
  return true
}

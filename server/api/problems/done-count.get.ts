import { z } from 'zod'
import type { AnswerProgress } from '#shared/types'

const querySchema = z.object({
  /** Local midnight of the child's tablet, so "today" matches the child's day, not the server's UTC one. */
  since: z.coerce.number().int().min(0)
})

/**
 * How many problems the child finished (solved, or with an answer shown) since `since`, and the
 * share of their answers right on the first try (null before the first finished problem).
 */
export default defineEventHandler(async (event) => {
  const { since } = await getValidatedQuery(event, querySchema.parse)
  const rows = useDb().prepare(`SELECT answers FROM attempts
    WHERE user_email = ? AND status IN ('solved', 'revealed') AND finished_at >= ? AND deleted = 0`)
    .all(LEARNER, since) as Array<{ answers: string }>
  const answers = rows.flatMap(row => JSON.parse(row.answers) as AnswerProgress[])
  const firstTry = answers.filter(item => item.solvedAtMs !== null && !item.revealed && item.tries <= 1).length
  return {
    count: rows.length,
    firstTryRate: answers.length ? firstTry / answers.length : null
  }
})

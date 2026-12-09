import { z } from 'zod'

const querySchema = z.object({
  /** Local midnight of the child's tablet, so "today" matches the child's day, not the server's UTC one. */
  since: z.coerce.number().int().min(0)
})

/** How many problems the child finished (solved, or with an answer shown) since `since`. */
export default defineEventHandler(async (event) => {
  const { since } = await getValidatedQuery(event, querySchema.parse)
  const row = useDb().prepare(`SELECT COUNT(*) AS count FROM attempts
    WHERE user_email = ? AND status IN ('solved', 'revealed') AND finished_at >= ? AND deleted = 0`)
    .get(LEARNER, since) as { count: number }
  return { count: row.count }
})

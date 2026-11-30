import { z } from 'zod'

const bodySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  tz: z.string().max(64).default('UTC')
})

/**
 * Removes one local day from every statistic (e.g. test runs). Finished attempts of that day are
 * flagged `deleted`, not erased; an attempt the child still has open is left alone.
 */
export default defineEventHandler(async (event) => {
  await requireParent(event)
  const body = await readValidatedBody(event, bodySchema.parse)
  const db = useDb()
  const format = localDayFormatter(body.tz)
  const ids = (db.prepare(`SELECT id, served_at FROM attempts
    WHERE user_email = ? AND served_at >= ? AND served_at < ? AND status != 'open' AND deleted = 0`)
    .all(LEARNER, ...localDayWindow(body.date)) as Array<{ id: number, served_at: number }>)
    .filter(row => format(row.served_at) === body.date)
    .map(row => row.id)
  const mark = db.prepare('UPDATE attempts SET deleted = 1 WHERE id = ?')
  db.transaction(() => ids.forEach(id => mark.run(id)))()
  return { deleted: ids.length }
})

import { z } from 'zod'
import type { DayStats, TypeStats } from '#shared/types'
import type { StatsAttemptRow } from '../../utils/stats'

const querySchema = z.object({
  ...periodFields,
  // IANA zone of the parent's browser: a day starts at their midnight, not the server's (UTC in Docker).
  tz: z.string().max(64).default('UTC'),
  /** Only this local day (YYYY-MM-DD), for the day's detail page. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
})

/** The time window to read: one local day (kept by local date below) or the chosen period. */
function range(query: { days: number, since?: number, date?: string }): [number, number] {
  return query.date ? localDayWindow(query.date) : [periodStart(query), Number.MAX_SAFE_INTEGER]
}

/**
 * Finished attempts grouped by the local day the problem was served, newest day first, each with
 * the same per-topic stats as the main table. Days without finished problems are left out.
 */
export default defineEventHandler(async (event): Promise<{ days: DayStats[], total: TypeStats }> => {
  await requireParent(event)
  const query = await getValidatedQuery(event, querySchema.parse)
  const rows = useDb().prepare(`SELECT a.type_key, a.status, a.active_ms, a.answers, a.hint_used, a.translation_opened,
      a.teacher_used, a.served_at
    FROM attempts a JOIN problems p ON p.id = a.problem_id
    WHERE a.served_at >= ? AND a.served_at < ? AND a.status != 'open' AND p.retired = 0 AND a.deleted = 0
    ORDER BY a.served_at DESC`).all(...range(query)) as Array<StatsAttemptRow & { served_at: number }>

  const format = localDayFormatter(query.tz)
  const byDay = new Map<string, StatsAttemptRow[]>()
  for (const row of rows) {
    const date = format(row.served_at)
    if (query.date && date !== query.date) {
      continue
    }
    byDay.set(date, [...(byDay.get(date) ?? []), row])
  }

  const order = loadTypeSettings().map(setting => setting.key)
  return {
    // Over exactly the days listed, for the footer row.
    total: computeTotalStats([...byDay.values()].flat()),
    days: [...byDay].map(([date, dayRows]) => ({
      date,
      activeMs: dayRows.reduce((sum, row) => sum + row.active_ms, 0),
      types: computeTypeStats(order, dayRows).filter(stats => stats.attempts > 0),
      total: computeTotalStats(dayRows)
    }))
  }
})

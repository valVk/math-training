import { z } from 'zod'
import type { DayStats } from '#shared/types'
import type { StatsAttemptRow } from '../../utils/stats'

const querySchema = z.object({
  ...periodFields,
  // IANA zone of the parent's browser: a day starts at their midnight, not the server's (UTC in Docker).
  tz: z.string().max(64).default('UTC'),
  /** Only this local day (YYYY-MM-DD), for the day's detail page. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
})

const HOUR_MS = 60 * 60 * 1000

/** Local YYYY-MM-DD formatter; an unknown zone falls back to UTC instead of failing. */
function dayFormatter(timeZone: string): Intl.DateTimeFormat {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  } catch {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' })
  }
}

/**
 * The time window to read. A single day is read with a margin of more than a day on each side,
 * because its local midnight can be up to 14 hours away from UTC midnight; rows are then kept by
 * their local date.
 */
function range(query: { days: number, since?: number, date?: string }): [number, number] {
  if (query.date) {
    const utcMidnight = Date.parse(`${query.date}T00:00:00Z`)
    return [utcMidnight - 36 * HOUR_MS, utcMidnight + 60 * HOUR_MS]
  }
  return [periodStart(query), Number.MAX_SAFE_INTEGER]
}

/**
 * Finished attempts grouped by the local day the problem was served, newest day first, each with
 * the same per-topic stats as the main table. Days without finished problems are left out.
 */
export default defineEventHandler(async (event): Promise<{ days: DayStats[] }> => {
  await requireParent(event)
  const query = await getValidatedQuery(event, querySchema.parse)
  const rows = useDb().prepare(`SELECT a.type_key, a.status, a.active_ms, a.answers, a.hint_used, a.translation_opened,
      a.teacher_used, a.served_at
    FROM attempts a JOIN problems p ON p.id = a.problem_id
    WHERE a.served_at >= ? AND a.served_at < ? AND a.status != 'open' AND p.retired = 0
    ORDER BY a.served_at DESC`).all(...range(query)) as Array<StatsAttemptRow & { served_at: number }>

  const format = dayFormatter(query.tz)
  const byDay = new Map<string, StatsAttemptRow[]>()
  for (const row of rows) {
    const date = format.format(row.served_at)
    if (query.date && date !== query.date) {
      continue
    }
    byDay.set(date, [...(byDay.get(date) ?? []), row])
  }

  const order = loadTypeSettings().map(setting => setting.key)
  return {
    days: [...byDay].map(([date, dayRows]) => ({
      date,
      activeMs: dayRows.reduce((sum, row) => sum + row.active_ms, 0),
      types: computeTypeStats(order, dayRows).filter(stats => stats.attempts > 0),
      total: computeTotalStats(dayRows)
    }))
  }
})

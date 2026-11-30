const HOUR_MS = 60 * 60 * 1000

/**
 * Returns a function giving a timestamp's local date as YYYY-MM-DD in the parent's IANA zone (a day
 * starts at their midnight, not the server's UTC one). An unknown zone falls back to UTC instead of
 * failing. The date is assembled from its parts, so the result does not depend on any locale's
 * date format.
 */
export function localDayFormatter(timeZone: string): (timestamp: number) => string {
  const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: '2-digit', day: '2-digit' }
  let formatter: Intl.DateTimeFormat
  try {
    formatter = new Intl.DateTimeFormat('en-US', { ...options, timeZone })
  } catch {
    formatter = new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' })
  }
  return (timestamp) => {
    const parts = Object.fromEntries(formatter.formatToParts(timestamp).map(part => [part.type, part.value]))
    return `${parts.year}-${parts.month}-${parts.day}`
  }
}

/**
 * A time window that surely contains the whole local day: local midnight can be up to 14 hours
 * away from UTC midnight, so read with a margin and keep rows whose local date matches.
 */
export function localDayWindow(date: string): [number, number] {
  const utcMidnight = Date.parse(`${date}T00:00:00Z`)
  return [utcMidnight - 36 * HOUR_MS, utcMidnight + 60 * HOUR_MS]
}
